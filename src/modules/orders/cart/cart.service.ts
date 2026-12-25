import { CartModel, ICartDocument } from './cart.model.js';
import { AddToCartDTO } from '@scan-and-dine/shared-types';
import { publishEvent, EventChannels } from '@scan-and-dine/event-bus';
import { priceOrderItems } from '../orders/order-pricing.service.js';

export class CartService {
  static async getCart(venueId: string, customerUUID: string): Promise<ICartDocument> {
    let cart = await CartModel.findOne({ venueId, customerUUID });
    if (!cart) {
      cart = await CartModel.create({
        venueId,
        customerUUID,
        items: [],
      });
    }
    return cart;
  }

  static async addItem(dto: AddToCartDTO): Promise<ICartDocument> {
    const { items: [item] } = await priceOrderItems(dto.venueId, [dto.item]);
    let cart = await CartModel.findOne({
      venueId: dto.venueId,
      customerUUID: dto.customerUUID,
    });

    if (!cart) {
      cart = new CartModel({
        venueId: dto.venueId,
        customerUUID: dto.customerUUID,
        tableNumber: dto.tableNumber,
        items: [],
      });
    }

    const itemTotal = item.itemTotal;

    // Only combine identical selections and instructions.
    const existingIndex = cart.items.findIndex(
      (i) => i.menuItemId.toString() === item.menuItemId &&
        i.unitPrice === item.unitPrice &&
        (i.specialInstructions || '') === (item.specialInstructions || '') &&
        JSON.stringify(i.modifiersSelected.map(({ groupName, optionName, extraPrice }) =>
          [groupName, optionName, extraPrice]).sort()) ===
        JSON.stringify(item.modifiersSelected.map(({ groupName, optionName, extraPrice }) =>
          [groupName, optionName, extraPrice]).sort())
    );

    if (existingIndex > -1) {
      cart.items[existingIndex].quantity += item.quantity;
      cart.items[existingIndex].itemTotal += itemTotal;
    } else {
      cart.items.push({
        ...item,
        itemTotal,
      });
    }

    await cart.save();

    // Bi-directional live cart sync via Redis -> WebSockets
    if (cart.tableNumber) {
      await publishEvent(EventChannels.CART_SESSION_UPDATED, {
        venueId: dto.venueId,
        tableNumber: cart.tableNumber,
        customerUUID: dto.customerUUID,
        items: cart.items,
        timestamp: new Date().toISOString(),
      });
    }

    return cart;
  }

  static async clearCart(venueId: string, customerUUID: string): Promise<void> {
    await CartModel.deleteOne({ venueId, customerUUID });
  }
}
