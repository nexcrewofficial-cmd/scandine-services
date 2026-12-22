import bcrypt from "bcryptjs";
import { z } from "zod";
import { UserModel } from "../../auth/users/user.model.js";
import { UserRole } from "../../auth/users/user.enum.js";
import type { AuthenticatedUser } from "../../../shared/middlewares/auth.middleware.js";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";
import { errorMessage } from "../../../shared/constants/messages.constant.js";
import { resolveBillingConnection } from "./billing.config.js";
import { HmacBillingProvider } from "./billing.client.js";
import type {
  BillingProvider,
  BillingQuery,
  BillingCreateOrder,
  BillingEditOrder,
  BillingUpdateStatus,
  BillingUpdateTable,
} from "./billing.interface.js";
import {
  billingCategoryResponse,
  billingProductResponse,
  billingTableResponse,
  billingOrderResponse,
  billingManagedTableBody,
  billingManagedTableUpdateBody,
} from "./billing.validation.js";

export class BillingService {
  static async unsupportedOperation(operation: string): Promise<never> {
    return await generateAPIError(
      errorMessage.invalid(`Billing ${operation} endpoint`),
      501,
    );
  }

  static async provider(venueId: string): Promise<BillingProvider> {
    return new HmacBillingProvider(await resolveBillingConnection(venueId));
  }

  static async categories(venueId: string, query: BillingQuery) {
    const provider = await this.provider(venueId);
    const categories = await provider.request(
      "GET",
      "categories",
      z.array(billingCategoryResponse),
      undefined,
      query,
    );
    return { categories, totalCount: categories.length };
  }

  static async products(venueId: string, query: BillingQuery) {
    const provider = await this.provider(venueId);
    const result = await provider.request(
      "GET",
      "products",
      z.object({
        items: z.array(billingProductResponse),
        total: z.number().int().nonnegative(),
      }),
      undefined,
      query,
    );
    return { products: result.items, totalCount: result.total };
  }

  static async product(venueId: string, id: string) {
    return (await this.provider(venueId)).request(
      "GET",
      `products/${id}`,
      billingProductResponse,
    );
  }

  static async toggleAvailability(venueId: string, id: string) {
    return (await this.provider(venueId)).request(
      "PATCH",
      `products/${id}/toggle-availability`,
      z.object({
        _id: z.string(),
        name: z.string(),
        isAvailable: z.boolean(),
      }),
    );
  }

  static async tables(venueId: string, query: BillingQuery) {
    const tables = await (
      await this.provider(venueId)
    ).request("GET", "tables", z.array(billingTableResponse), undefined, query);
    return { tables, totalCount: tables.length };
  }

  static async table(venueId: string, id: string) {
    return (await this.provider(venueId)).request(
      "GET",
      `tables/${id}`,
      billingTableResponse,
    );
  }

  static async createTable(
    venueId: string,
    input: z.infer<typeof billingManagedTableBody>,
  ) {
    return (await this.provider(venueId)).request(
      "POST",
      "tables",
      billingTableResponse,
      input,
    );
  }

  static async updateManagedTable(
    venueId: string,
    id: string,
    input: z.infer<typeof billingManagedTableUpdateBody>,
  ) {
    return (await this.provider(venueId)).request(
      "PUT",
      `tables/${id}`,
      billingTableResponse,
      input,
    );
  }

  static async deleteTable(venueId: string, id: string) {
    return (await this.provider(venueId)).request(
      "DELETE",
      `tables/${id}`,
      z.unknown(),
    );
  }

  private static async approve(
    venueId: string,
    actor: AuthenticatedUser,
    pin?: string,
  ) {
    if (![UserRole.VENUE_ADMIN, UserRole.MANAGER].includes(actor.role)) {
      return await generateAPIError(errorMessage.forbidden, 403);
    }
    if (!pin)
      return await generateAPIError(
        errorMessage.isRequired("Manager PIN"),
        400,
      );
    const manager = await UserModel.findOne({
      _id: actor.userId,
      venueId,
      deletedAt: null,
      isActive: true,
      role: { $in: [UserRole.VENUE_ADMIN, UserRole.MANAGER] },
    }).select("pinCodeHash");
    if (
      !manager?.pinCodeHash ||
      !(await bcrypt.compare(pin, manager.pinCodeHash))
    ) {
      return await generateAPIError(errorMessage.invalidPin, 403);
    }
  }

  static async updateTable(
    venueId: string,
    id: string,
    body: BillingUpdateTable,
    actor: AuthenticatedUser,
  ) {
    const provider = await this.provider(venueId);
    if (body.force) {
      if (body.status !== "available" || body.confirmSettlement !== true) {
        return await generateAPIError(
          errorMessage.billingSettlementConfirmation,
          400,
        );
      }
      await this.approve(venueId, actor, body.managerPin);
    }
    return provider.request("PATCH", `tables/${id}`, billingTableResponse, {
      status: body.status,
      force: body.force,
    });
  }

  static async orders(venueId: string, query: BillingQuery) {
    if (
      query.startDate &&
      query.endDate &&
      String(query.startDate) > String(query.endDate)
    ) {
      return await generateAPIError(errorMessage.invalid("Date range"), 400);
    }
    const result = await (
      await this.provider(venueId)
    ).request(
      "GET",
      "orders",
      z.object({
        orders: z.array(billingOrderResponse),
        total: z.number().int().nonnegative(),
      }),
      undefined,
      query,
    );
    return { orders: result.orders, totalCount: result.total };
  }

  static async order(venueId: string, id: string) {
    return (await this.provider(venueId)).request(
      "GET",
      `orders/${id}`,
      billingOrderResponse,
    );
  }

  private static async normalizeItems(
    provider: BillingProvider,
    items: BillingCreateOrder["items"],
  ) {
    const normalized: BillingCreateOrder["items"] = [];
    const products = new Map<string, z.infer<typeof billingProductResponse>>();
    for (const item of items) {
      let product = products.get(item.menuItemId);
      if (!product) {
        product = await provider.request(
          "GET",
          `products/${item.menuItemId}`,
          billingProductResponse,
        );
        products.set(item.menuItemId, product);
      }
      if (!product.isAvailable)
        return await generateAPIError(
          errorMessage.invalid("Available item"),
          400,
        );
      const selectedGroups = new Set<string>();
      const selectedOptions: BillingCreateOrder["items"][number]["selectedOptions"] =
        [];
      for (const selection of item.selectedOptions) {
        const group = product.options?.[Number(selection.optionId)];
        const choice = group?.choices[Number(selection.choiceId)];
        const groupId = String(Number(selection.optionId));
        if (!group || !choice || selectedGroups.has(groupId)) {
          return await generateAPIError(
            errorMessage.invalid("Modifier selection"),
            400,
          );
        }
        selectedGroups.add(groupId);
        selectedOptions.push({
          optionId: groupId,
          choiceId: String(Number(selection.choiceId)),
          optionLabel: group.label,
          choiceLabel: choice.label,
          priceModifier: choice.priceModifier,
        });
      }
      if (
        product.options?.some(
          (group, index) =>
            group.required && !selectedGroups.has(String(index)),
        )
      ) {
        return await generateAPIError(errorMessage.modifierRequired, 400);
      }
      normalized.push({ ...item, selectedOptions });
    }
    return normalized;
  }

  static async createOrder(
    venueId: string,
    body: BillingCreateOrder,
    actor: AuthenticatedUser,
  ) {
    const provider = await this.provider(venueId);
    const waiter = await UserModel.findOne({
      _id: actor.userId,
      venueId,
      deletedAt: null,
      isActive: true,
    }).select("firstName lastName");
    if (!waiter) return await generateAPIError(errorMessage.forbidden, 403);
    const items = await this.normalizeItems(provider, body.items);
    // Local user IDs are not external waiter IDs; only the display name is sent.
    return provider.request("POST", "orders", billingOrderResponse, {
      ...body,
      items,
      waiterName: `${waiter.firstName} ${waiter.lastName}`.trim(),
    });
  }

  static async createCustomerOrder(
    venueId: string,
    body: BillingCreateOrder,
  ) {
    const provider = await this.provider(venueId);
    const items = await this.normalizeItems(provider, body.items);
    return provider.request("POST", "orders", billingOrderResponse, {
      ...body,
      items,
    });
  }

  static async editOrder(venueId: string, id: string, body: BillingEditOrder) {
    const provider = await this.provider(venueId);
    const current = await provider.request(
      "GET",
      `orders/${id}`,
      billingOrderResponse,
    );
    if (current.status !== "new" || current.paymentStatus === "paid") {
      return await generateAPIError(errorMessage.billingOrderLocked, 409);
    }
    const items = await this.normalizeItems(provider, body.items);
    return provider.request("PUT", `orders/${id}`, billingOrderResponse, {
      items,
    });
  }

  static async updateStatus(
    venueId: string,
    id: string,
    body: BillingUpdateStatus,
    actor: AuthenticatedUser,
  ) {
    const provider = await this.provider(venueId);
    if (body.status === "completed" && body.confirmSettlement !== true) {
      return await generateAPIError(
        errorMessage.billingSettlementConfirmation,
        400,
      );
    }
    if (body.status === "completed" || body.status === "cancelled")
      await this.approve(venueId, actor, body.managerPin);
    const current = await provider.request(
      "GET",
      `orders/${id}`,
      billingOrderResponse,
    );
    if (current.status === "completed" || current.paymentStatus === "paid") {
      return await generateAPIError(errorMessage.billingOrderLocked, 409);
    }
    return provider.request(
      "PATCH",
      `orders/${id}/status`,
      billingOrderResponse,
      { status: body.status },
    );
  }
}
