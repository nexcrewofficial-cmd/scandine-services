import { z } from "zod";
import { MenuItemModel } from "../../menu/menu-items/menu-item.model.js";
import { VenueModel } from "../../menu/venues/venue.model.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";
import { KdsItemStatus, type IOrderItem, type IOrderFinancials } from "@scan-and-dine/shared-types";
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";
import { orderSelectionSchema } from "./order.validation.js";

export async function priceOrderItems(venueId: string, input: unknown): Promise<{
  items: IOrderItem[];
  rates: number[];
}> {
  const selections = z.array(orderSelectionSchema).min(1).max(100).parse(input);
  const venue = await VenueModel.findOne({ _id: venueId, isDelete: { $ne: true }, deletedAt: null });
  if (!venue || !venue.isActive) throw AppError.notFound(errorMessage.notFound("Venue"));
  if (await hasEnabledBillingConnection(venueId)) {
    const rates: number[] = [];
    const items = await Promise.all(selections.map(async (selection): Promise<IOrderItem> => {
      const product = await BillingService.product(venueId, selection.menuItemId);
      if (!product.isAvailable) throw AppError.badRequest(errorMessage.notFound("Available menu item"));
      const seen = new Set<string>();
      const modifiersSelected = selection.modifiersSelected.map((choice) => {
        const group = product.options?.find((entry) => entry.label === choice.groupName);
        const option = group?.choices.find((entry) => entry.label === choice.optionName);
        const key = JSON.stringify([choice.groupName, choice.optionName]);
        if (!option || seen.has(key)) throw AppError.badRequest(errorMessage.invalid("Modifier selection"));
        seen.add(key);
        return { groupName: group!.label, optionName: option.label, extraPrice: option.priceModifier };
      });
      for (const group of product.options ?? []) {
        const count = modifiersSelected.filter((choice) => choice.groupName === group.label).length;
        if (group.required && !count) throw AppError.badRequest(errorMessage.modifierRequired);
      }
      return {
        menuItemId: product._id, name: product.name, quantity: selection.quantity,
        unitPrice: product.salePrice, modifiersSelected,
        itemTotal: Math.round((product.salePrice + modifiersSelected.reduce((sum, item) => sum + item.extraPrice, 0)) * selection.quantity * 100) / 100,
        kdsStatus: KdsItemStatus.PENDING, specialInstructions: selection.specialInstructions,
      };
    }));
    rates.push(...items.map(() => venue.settings?.taxRate ?? 5));
    return { items, rates };
  }
  const products = await MenuItemModel.find({
    _id: { $in: selections.map((item) => item.menuItemId) },
    venueId, deletedAt: null, isAvailable: true,
  });
  const productMap = new Map(products.map((item) => [item._id.toString(), item]));
  const rates: number[] = [];
  const items = selections.map((selection): IOrderItem => {
    const product = productMap.get(selection.menuItemId.toLowerCase());
    if (!product || (product.soldOutUntil && product.soldOutUntil > new Date())) {
      throw AppError.badRequest(errorMessage.notFound("Available menu item"));
    }
    const seen = new Set<string>();
    const modifiersSelected = selection.modifiersSelected.map((choice) => {
      const group = product.modifierGroups?.find((entry) => entry.name === choice.groupName);
      const option = group?.options.find((entry) => entry.name === choice.optionName);
      const key = JSON.stringify([choice.groupName, choice.optionName]);
      if (!option) {
        throw AppError.badRequest(
          `Invalid modifier option "${choice.optionName}" for group "${choice.groupName}" on "${product.name}"`
        );
      }
      if (seen.has(key)) {
        throw AppError.badRequest(
          `Duplicate modifier option "${choice.optionName}" for group "${choice.groupName}" on "${product.name}"`
        );
      }
      seen.add(key);
      return { groupName: group!.name, optionName: option.name, extraPrice: option.extraPrice ?? 0 };
    });
    for (const group of product.modifierGroups ?? []) {
      const count = modifiersSelected.filter((choice) => choice.groupName === group.name).length;
      const min = Math.max(group.required ? 1 : 0, group.minSelections ?? 0);
      const max = group.maxSelections ?? 1;
      if (count < min) {
        throw AppError.badRequest(
          `Modifier group "${group.name}" on "${product.name}" requires at least ${min} selection(s)`
        );
      }
      if (count > max) {
        throw AppError.badRequest(
          `Modifier group "${group.name}" on "${product.name}" allows at most ${max} selection(s)`
        );
      }
    }
    rates.push(product.taxOverride ?? venue.settings?.taxRate ?? 5);
    return {
      menuItemId: product._id.toString(), name: product.name, quantity: selection.quantity,
      unitPrice: product.price, modifiersSelected,
      itemTotal: Math.round((product.price + modifiersSelected.reduce((sum, item) => sum + item.extraPrice, 0)) * selection.quantity * 100) / 100,
      stationTag: product.stationTag, kdsStatus: KdsItemStatus.PENDING,
      specialInstructions: selection.specialInstructions,
    };
  });
  return { items, rates };
}

export function calculateOrderFinancials(items: IOrderItem[], rates: number[], discount = 0): IOrderFinancials {
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.itemTotal, 0) * 100) / 100;
  const appliedDiscount = Math.min(subtotal, Math.max(0, discount));
  const multiplier = subtotal ? (subtotal - appliedDiscount) / subtotal : 0;
  const totalTax = Math.round(items.reduce((sum, item, index) =>
    sum + item.itemTotal * multiplier * rates[index] / 100, 0) * 100) / 100;
  const net = subtotal - appliedDiscount;
  return { subtotal, totalTax, discountTotal: appliedDiscount, tipAmount: 0,
    platformFee: Math.round(net * 0.015 * 100) / 100,
    grandTotal: Math.round((net + totalTax) * 100) / 100 };
}
