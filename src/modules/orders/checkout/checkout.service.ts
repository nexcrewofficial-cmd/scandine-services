import { OrderModel } from "../orders/order.model.js";
import { CartModel } from "../cart/cart.model.js";
import { OrderUtils } from "../orders/order.utils.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";
import { OrderStatus, PaymentStatus, PaymentMethod, OrderType } from "@scan-and-dine/shared-types";
import { publishEvent, EventChannels } from "@scan-and-dine/event-bus";
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";
import { calculateOrderFinancials, priceOrderItems } from "../orders/order-pricing.service.js";

export class CheckoutService {
  // Cash / Pay Later at Counter (Cafe Mode)
  static async checkoutWithCash(
    venueId: string,
    customerUUID: string,
    tableNumber: string
  ) {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("customer cash checkout");
    }
    const cart = await CartModel.findOne({ venueId, customerUUID });
    if (!cart || cart.items.length === 0) {
      throw AppError.badRequest(errorMessage.cartEmpty);
    }

    const priced = await priceOrderItems(venueId, cart.items.map((item) => ({
      menuItemId: item.menuItemId.toString(), quantity: item.quantity,
      modifiersSelected: item.modifiersSelected, specialInstructions: item.specialInstructions,
    })));
    const financials = calculateOrderFinancials(priced.items, priced.rates, cart.discountAmount || 0);
    const orderNumber = OrderUtils.generateOrderNumber();

    const order = await OrderModel.create({
      venueId,
      customerUUID,
      tableNumber,
      orderType: OrderType.DINE_IN,
      items: priced.items,
      financials,
      paymentStatus: PaymentStatus.UNPAID,
      paymentMethod: PaymentMethod.CASH,
      orderNumber,
      status: OrderStatus.SENT_TO_KITCHEN,
    });

    // Clear cart after checkout
    await CartModel.deleteOne({ venueId, customerUUID });

    // Broadcast to KDS and Waiter apps via Redis bus
    await publishEvent(EventChannels.ORDER_CREATED, {
      venueId,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      status: order.status,
    });

    return order;
  }
}
