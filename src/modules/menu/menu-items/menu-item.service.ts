import type {
  CreateMenuItemInput,
  UpdateMenuItemInput,
} from "./menu-item.interface.js";
import {
  createMenuItemSchema,
  updateMenuItemSchema,
  menuItemAvailabilitySchema,
} from "./menu-item.validation.js";
import { flattenUpdate } from "../../../shared/utils/update.util.js";
import { FilterQuery } from "mongoose";
import { MenuItemModel, IMenuItemDocument } from "./menu-item.model.js";
import { CategoryModel } from "../categories/category.model.js";
import { VenueService } from "../venues/venue.service.js";
import {
  AppError,
  errorMessage,
} from "../../../shared/constants/messages.constant.js";
import {
  StationTag,
  MenuItemQueryFilters,
  ListResult,
} from "@scan-and-dine/shared-types";
import { publishEvent, EventChannels } from "@scan-and-dine/event-bus";
import {
  parsePaginationQuery,
  parseBooleanFilter,
  escapeRegex,
} from "../../../shared/utils/query.util.js";
import { hasEnabledBillingConnection } from "../../orders/billing/billing.config.js";
import { BillingService } from "../../orders/billing/billing.service.js";
import type { BillingProductResponse } from "../../orders/billing/billing.validation.js";
import type { BillingQuery } from "../../orders/billing/billing.interface.js";

export class MenuItemService {
  static async getPublicCatalog(venueIdentifier: string) {
    const venue = await VenueService.getPublicVenue(venueIdentifier);

    if (await hasEnabledBillingConnection(String(venue._id))) {
      const [{ categories }, { products, totalCount }] = await Promise.all([
        BillingService.categories(String(venue._id), { active: true }),
        BillingService.products(String(venue._id), { availableOnly: true, limit: 100 }),
      ]);
      return {
        venue: {
          id: venue._id,
          name: venue.name,
          slug: venue.slug,
          bannerUrl: venue.bannerUrl,
          heroBanner: venue.heroBanner,
          logoUrl: venue.logoUrl,
          operatingMode: venue.operatingMode,
          settings: venue.settings,
          featureFlags: venue.featureFlags,
        },
        categories,
        items: products,
        totalCount,
      };
    }

    const categories = await CategoryModel.find({
      venueId: venue._id,
      isActive: true,
      deletedAt: null,
    }).sort({ sortOrder: 1 });

    const rawItems = await MenuItemModel.find({
      venueId: venue._id,
      deletedAt: null,
    }).populate("categoryId", "name icon").sort({ name: 1 });
    const items = rawItems.map((item) => {
      const category = item.categoryId as unknown as { _id: unknown; name: string; icon?: string };
      const itemData = item.toObject();
      return {
        ...itemData,
        salePrice: item.price,
        gstRate: item.taxOverride,
        category: category && typeof category === "object"
          ? { _id: category._id, name: category.name, icon: category.icon }
          : undefined,
        options: (item.modifierGroups ?? []).map((group) => ({
          _id: String(group.name),
          label: group.name,
          required: group.required && group.options.length > 0,
          choices: group.options.map((option) => ({
            _id: String(option.name),
            label: option.name,
            priceModifier: option.extraPrice,
          })),
        })),
      };
    });

    return {
      venue: {
        id: venue._id,
        name: venue.name,
        slug: venue.slug,
        bannerUrl: venue.bannerUrl,
          heroBanner: venue.heroBanner,
        logoUrl: venue.logoUrl,
        operatingMode: venue.operatingMode,
        settings: venue.settings,
        featureFlags: venue.featureFlags,
      },
      categories,
      items,
      totalCount: items.length,
    };
  }

  static async listItems(
    venueId: string,
    rawQuery: MenuItemQueryFilters = {},
  ): Promise<
    | ListResult<"products", IMenuItemDocument>
    | ListResult<"products", BillingProductResponse>
  > {
    if (await hasEnabledBillingConnection(venueId)) {
      const isAvailable = parseBooleanFilter(rawQuery.isAvailable);
      const query: BillingQuery = {
        page: rawQuery.page,
        limit: rawQuery.limit,
        category: rawQuery.categoryId,
        search: rawQuery.search ?? rawQuery.q,
        availableOnly: isAvailable === true ? true : undefined,
      };
      return BillingService.products(venueId, query);
    }
    const { limit, skip, hasPaging, search, sort } = parsePaginationQuery(
      rawQuery,
      {
        name: 1,
      },
    );

    const query: FilterQuery<IMenuItemDocument> = { venueId, deletedAt: null };

    if (rawQuery.categoryId && typeof rawQuery.categoryId === "string") {
      query.categoryId = rawQuery.categoryId;
    }

    const isAvailable = parseBooleanFilter(rawQuery.isAvailable);
    if (isAvailable !== undefined) {
      query.isAvailable = isAvailable;
    }

    if (rawQuery.stationTag && typeof rawQuery.stationTag === "string") {
      query.stationTag = rawQuery.stationTag as StationTag;
    }

    if (rawQuery.minPrice !== undefined || rawQuery.maxPrice !== undefined) {
      const priceFilter: Record<string, number> = {};
      if (rawQuery.minPrice !== undefined) {
        const min = Number(rawQuery.minPrice);
        if (!isNaN(min)) priceFilter.$gte = min;
      }
      if (rawQuery.maxPrice !== undefined) {
        const max = Number(rawQuery.maxPrice);
        if (!isNaN(max)) priceFilter.$lte = max;
      }
      if (Object.keys(priceFilter).length > 0) {
        query.price = priceFilter;
      }
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      query.$or = [
        { name: regex },
        { shortName: regex },
        { description: regex },
      ];
    }

    const total = await MenuItemModel.countDocuments(query);
    const mQuery = MenuItemModel.find(query)
      .populate("categoryId", "name")
      .sort(sort);

    if (hasPaging) {
      mQuery.skip(skip).limit(limit);
    }

    const data = await mQuery;

    return {
      products: data,
      totalCount: total,
    };
  }

  static async getItemById(
    venueId: string,
    itemId: string,
  ): Promise<IMenuItemDocument | BillingProductResponse> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.product(venueId, itemId);
    }
    const item = await MenuItemModel.findOne({
      _id: itemId,
      venueId,
      deletedAt: null,
    });
    if (!item) {
      throw AppError.notFound(errorMessage.notFound("Menu item"));
    }
    return item;
  }

  static async createItem(
    venueId: string,
    dto: CreateMenuItemInput,
  ): Promise<IMenuItemDocument> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("product create");
    }
    const sanitized = createMenuItemSchema.parse(dto);
    this.validateModifierGroups(sanitized.modifierGroups);
    return MenuItemModel.create({ ...sanitized, venueId });
  }

  static async updateItem(
    venueId: string,
    itemId: string,
    updates: UpdateMenuItemInput,
  ): Promise<IMenuItemDocument> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("product update");
    }
    const sanitized = updateMenuItemSchema.parse(updates);
    this.validateModifierGroups(sanitized.modifierGroups);
    const item = await MenuItemModel.findOneAndUpdate(
      { _id: itemId, venueId, deletedAt: null },
      { $set: flattenUpdate(sanitized) },
      { new: true, runValidators: true },
    );
    if (!item) {
      throw AppError.notFound(errorMessage.notFound("Menu item"));
    }
    return item;
  }

  private static validateModifierGroups(
    groups: CreateMenuItemInput["modifierGroups"],
  ): void {
    const invalidGroup = groups?.find(
      (group) => (group.required || (group.minSelections ?? 0) > 0) && group.options.length === 0,
    );
    if (invalidGroup) {
      throw AppError.badRequest("Required modifier group must contain at least one choice.");
    }
  }

  // Instant Out-of-Stock Toggle
  static async toggleAvailability(
    venueId: string,
    itemId: string,
    isAvailable: boolean,
  ): Promise<IMenuItemDocument | BillingProductResponse> {
    if (await hasEnabledBillingConnection(venueId)) {
      const current = await BillingService.product(venueId, itemId);
      if (current.isAvailable !== isAvailable) {
        await BillingService.toggleAvailability(venueId, itemId);
        await publishEvent(
          isAvailable ? EventChannels.ITEM_RESTOCKED : EventChannels.ITEM_86ED,
          {
            venueId,
            menuItemId: itemId,
            isAvailable,
            timestamp: new Date().toISOString(),
          },
        );
        return BillingService.product(venueId, itemId);
      }
      return current;
    }
    const item = await MenuItemModel.findOneAndUpdate(
      { _id: itemId, venueId, deletedAt: null },
      { $set: menuItemAvailabilitySchema.parse({ isAvailable }) },
      { new: true, runValidators: true },
    );

    if (!item) {
      throw AppError.notFound(errorMessage.notFound("Menu item"));
    }

    // Publish event across Redis bus so service-websockets notifies all active customer phones
    await publishEvent(
      isAvailable ? EventChannels.ITEM_RESTOCKED : EventChannels.ITEM_86ED,
      {
        venueId,
        menuItemId: item._id.toString(),
        isAvailable,
        timestamp: new Date().toISOString(),
      },
    );

    return item;
  }

  static async deleteItem(venueId: string, itemId: string): Promise<void> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("product delete");
    }
    const item = await MenuItemModel.findOneAndUpdate(
      { _id: itemId, venueId },
      { deletedAt: new Date() },
    );
    if (!item) {
      throw AppError.notFound(errorMessage.notFound("Menu item"));
    }
  }
}
