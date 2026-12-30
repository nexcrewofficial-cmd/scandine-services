import { OrderModel, IOrderDocument } from '../orders/order.model.js';
import { VenueModel } from '../../menu/venues/venue.model.js';
import { MenuItemModel } from '../../menu/menu-items/menu-item.model.js';
import { AppError, errorMessage } from "../../../shared/middlewares/index.js";
import { OrderStatus, KdsItemStatus } from '../orders/order.enum.js';
import type { ListResult } from "@scan-and-dine/shared-types";
import { publishEvent, EventChannels } from '../../../shared/event-bus/index.js';
import {
  KDSTicketSummary,
  KDSTicketItem,
  KDSKanbanView,
  KOTPrintSlip,
} from './kds.interface.js';
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";
import type { AuthenticatedUser } from "../../../shared/middlewares/auth.middleware.js";
import { UserRole } from "../../auth/users/user.enum.js";

export class KDSService {
  /**
   * Fetches active kitchen tickets with algorithmic SLA timers.
   * Supports filtering by kitchen station (e.g. BAR, GRILL, DESSERT) and Kanban view format.
   */
  static async getActiveTickets(
    venueId: string,
    stationTag?: string,
    view?: string
  ): Promise<ListResult<"tickets", KDSTicketSummary> | KDSKanbanView> {
    if (await hasEnabledBillingConnection(venueId)) {
      const { orders } = await BillingService.orders(venueId, { status: "active", limit: 100 });
      const now = Date.now();
      const tickets: KDSTicketSummary[] = orders
        .filter((order) => order.status === "new" || order.status === "cooking" || order.status === "ready")
        .map((order) => {
          const placedAt = order.createdAt;
          const elapsedMinutes = placedAt ? Math.max(0, Math.floor((now - new Date(placedAt).getTime()) / 60000)) : 0;
          const status = order.status === "new" ? OrderStatus.SENT_TO_KITCHEN : order.status === "cooking" ? OrderStatus.PREPARING : OrderStatus.READY;
          const items: KDSTicketItem[] = order.items.map((item, index) => ({
            index,
            name: item.name,
            quantity: item.quantity,
            modifiers: item.selectedOptions?.map((option) => option.choiceLabel) ?? [],
            kdsStatus: order.status === "new" ? KdsItemStatus.PENDING : order.status === "cooking" ? KdsItemStatus.COOKING : KdsItemStatus.READY,
            specialInstructions: item.notes,
          }));
          return {
            orderId: order._id,
            orderNumber: order._id,
            tableNumber: order.tableNumber,
            orderType: "DINE_IN",
            status,
            elapsedMinutes,
            slaColor: elapsedMinutes >= 15 ? "FLASHING_RED" : elapsedMinutes >= 10 ? "YELLOW" : "GREEN",
            placedAt,
            items,
          };
        });
      const filtered = tickets.map((ticket) => ({
        ...ticket,
        items: ticket.items.filter((item) => !stationTag || item.stationTag === stationTag),
      })).filter((ticket) => !stationTag || ticket.items.length > 0);
      if (view === "kanban") return {
        newTickets: filtered.filter((ticket) => ticket.status === OrderStatus.SENT_TO_KITCHEN),
        preparingTickets: filtered.filter((ticket) => ticket.status === OrderStatus.PREPARING),
        readyTickets: filtered.filter((ticket) => ticket.status === OrderStatus.READY),
        totalActive: filtered.length,
        totalCount: filtered.length,
      };
      return { tickets: filtered, totalCount: filtered.length };
    }
    const orders = await OrderModel.find({
      venueId,
      status: {
        $in: [
          OrderStatus.SENT_TO_KITCHEN,
          OrderStatus.PREPARING,
          OrderStatus.READY,
        ],
      },
      deletedAt: null,
    }).sort({ 'timing.placedAt': 1 });

    const now = Date.now();

    const tickets: KDSTicketSummary[] = [];

    for (const order of orders) {
      const placedMs = order.timing.placedAt
        ? new Date(order.timing.placedAt).getTime()
        : now;
      const elapsedMinutes = Math.max(0, Math.floor((now - placedMs) / (1000 * 60)));

      // Algorithmic SLA Timers: Green (0-10m), Yellow (10-15m), Flashing Red (15m+)
      let slaColor: 'GREEN' | 'YELLOW' | 'FLASHING_RED' = 'GREEN';
      if (elapsedMinutes >= 15) {
        slaColor = 'FLASHING_RED';
      } else if (elapsedMinutes >= 10) {
        slaColor = 'YELLOW';
      }

      // Filter items if specific station requested (or return all for Expo screen)
      const mappedItems: KDSTicketItem[] = order.items
        .map((item, index) => ({
          index,
          name: item.name,
          quantity: item.quantity,
          modifiers: item.modifiersSelected.map((m) => m.optionName),
          kdsStatus: item.kdsStatus,
          stationTag: item.stationTag,
          specialInstructions: item.specialInstructions,
        }))
        .filter((item) => !stationTag || item.stationTag === stationTag);

      // If station filter active, only include tickets that have items for this station
      if (stationTag && mappedItems.length === 0) {
        continue;
      }

      tickets.push({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        tableNumber: order.tableNumber,
        orderType: order.orderType,
        status: order.status,
        version: order.version,
        elapsedMinutes,
        slaColor,
        placedAt: order.timing.placedAt?.toISOString(),
        acceptedAt: order.timing.acceptedAt?.toISOString(),
        items: mappedItems,
      });
    }

    // Return Kanban structure if requested
    if (view === 'kanban') {
      const kanban: KDSKanbanView = {
        newTickets: tickets.filter((t) => t.status === OrderStatus.SENT_TO_KITCHEN),
        preparingTickets: tickets.filter((t) => t.status === OrderStatus.PREPARING),
        readyTickets: tickets.filter((t) => t.status === OrderStatus.READY),
        totalActive: tickets.length,
        totalCount: tickets.length,
      };
      return kanban;
    }

    return { tickets, totalCount: tickets.length };
  }

  /**
   * Advance overall ticket status (e.g. SENT_TO_KITCHEN -> PREPARING -> READY)
   */
  static async advanceTicketStatus(
    venueId: string,
    orderId: string,
    nextStatus: OrderStatus,
    actor?: AuthenticatedUser,
  ): Promise<IOrderDocument | import("../billing/billing.validation.js").BillingOrderResponse> {
    if (await hasEnabledBillingConnection(venueId)) {
      const status = nextStatus === OrderStatus.PREPARING ? "cooking" : nextStatus === OrderStatus.READY ? "ready" : undefined;
      if (!status) return BillingService.unsupportedOperation("KDS status update");
      return BillingService.updateStatus(venueId, orderId, { status }, actor ?? { userId: "", role: UserRole.KITCHEN_STAFF, venueId });
    }
    const order = await OrderModel.findOne({ _id: orderId, venueId, deletedAt: null });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order ticket"));
    }

    const previousStatus = order.status;
    if (!((previousStatus === OrderStatus.SENT_TO_KITCHEN && nextStatus === OrderStatus.PREPARING) ||
          (previousStatus === OrderStatus.PREPARING && nextStatus === OrderStatus.READY))) {
      throw AppError.conflict(errorMessage.invalid("Order status transition"));
    }
    order.$where = { status: previousStatus, version: order.version, deletedAt: null };
    order.version += 1;
    order.status = nextStatus;

    if (nextStatus === OrderStatus.PREPARING) {
      order.timing.acceptedAt = new Date();
      // Advance any pending items to COOKING
      order.items.forEach((item) => {
        if (item.kdsStatus === KdsItemStatus.PENDING) {
          item.kdsStatus = KdsItemStatus.COOKING;
        }
      });

      await order.save();
      await publishEvent(EventChannels.FOOD_PREPARING, {
        venueId,
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        tableNumber: order.tableNumber,
        status: order.status,
        timestamp: new Date().toISOString(),
      });
    } else if (nextStatus === OrderStatus.READY) {
      order.timing.preparedAt = new Date();
      // Mark all items READY
      order.items.forEach((item) => {
        item.kdsStatus = KdsItemStatus.READY;
      });

      await order.save();
      // Broadcast alert to floor staff (waiter app) and customer
      await publishEvent(EventChannels.FOOD_READY, {
        venueId,
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        tableNumber: order.tableNumber,
        status: order.status,
        timestamp: new Date().toISOString(),
      });
    }

    return order;
  }

  /**
   * Item-Level Status Updates for Advanced Multi-Station Routing & Expo Screen.
   * If all items in the order reach READY, the order automatically transitions to READY.
   */
  static async updateItemStatus(
    venueId: string,
    orderId: string,
    itemIndex: number,
    kdsStatus: KdsItemStatus
  ): Promise<IOrderDocument> {
    if (await hasEnabledBillingConnection(venueId)) return BillingService.unsupportedOperation("item-level KDS status update");
    const order = await OrderModel.findOne({ _id: orderId, venueId, deletedAt: null });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order ticket"));
    }

    if (!order.items[itemIndex]) {
      throw AppError.badRequest(errorMessage.itemIndexNotFound(itemIndex));
    }

    const previousStatus = order.status;
    const previousItemStatus = order.items[itemIndex].kdsStatus;
    if (!([OrderStatus.SENT_TO_KITCHEN, OrderStatus.PREPARING].includes(previousStatus)) ||
        !((previousItemStatus === KdsItemStatus.PENDING && kdsStatus === KdsItemStatus.COOKING) ||
          (previousItemStatus === KdsItemStatus.COOKING && kdsStatus === KdsItemStatus.READY))) {
      throw AppError.conflict(errorMessage.invalid("Kitchen item status transition"));
    }
    order.$where = { status: previousStatus, version: order.version, deletedAt: null };
    order.version += 1;
    order.items[itemIndex].kdsStatus = kdsStatus;

    // If order was in SENT_TO_KITCHEN and cooking started, auto-advance order to PREPARING
    if (
      kdsStatus === KdsItemStatus.COOKING &&
      order.status === OrderStatus.SENT_TO_KITCHEN
    ) {
      order.status = OrderStatus.PREPARING;
      order.timing.acceptedAt = new Date();
    }

    // Check if ALL items across all stations are now READY
    const allItemsReady = order.items.every(
      (item) => item.kdsStatus === KdsItemStatus.READY
    );

    if (allItemsReady && order.status !== OrderStatus.READY) {
      order.status = OrderStatus.READY;
      order.timing.preparedAt = new Date();

      await order.save();
      // Trigger automatic food ready notification to Waiter app
      await publishEvent(EventChannels.FOOD_READY, {
        venueId,
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        tableNumber: order.tableNumber,
        status: order.status,
        timestamp: new Date().toISOString(),
      });
    } else {
      await order.save();
      // Broadcast item-level change
      await publishEvent(EventChannels.KDS_ITEM_STATUS_CHANGED, {
        venueId,
        orderId: order._id.toString(),
        itemIndex,
        itemName: order.items[itemIndex].name,
        kdsStatus,
        allItemsReady,
        timestamp: new Date().toISOString(),
      });
    }

    return order;
  }

  /**
   * Undo Safety Buffer: Reverts an accidental READY status back to PREPARING.
   */
  static async undoTicketStatus(
    venueId: string,
    orderId: string
  ): Promise<IOrderDocument> {
    if (await hasEnabledBillingConnection(venueId)) return BillingService.unsupportedOperation("KDS undo");
    const order = await OrderModel.findOne({ _id: orderId, venueId, deletedAt: null });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order ticket"));
    }

    if (order.status !== OrderStatus.READY) {
      throw AppError.badRequest(errorMessage.undoReadyTicketsOnly);
    }

    order.$where = { status: OrderStatus.READY, version: order.version, deletedAt: null };
    order.version += 1;
    order.status = OrderStatus.PREPARING;
    order.timing.preparedAt = undefined;

    // Revert items back to COOKING
    order.items.forEach((item) => {
      item.kdsStatus = KdsItemStatus.COOKING;
    });

    await order.save();
    await publishEvent(EventChannels.ORDER_STATUS_CHANGED, {
      venueId,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      status: order.status,
      timestamp: new Date().toISOString(),
    });

    return order;
  }

  /**
   * Thermal KOT (Kitchen Order Ticket) Printing Engine.
   * Generates formatted ESC/POS printable payload and dispatches KOT_PRINT_REQUESTED event.
   */
  static async printKOT(
    venueId: string,
    orderId: string,
    stationTag?: string
  ): Promise<KOTPrintSlip> {
    if (await hasEnabledBillingConnection(venueId)) {
      const order = await BillingService.order(venueId, orderId);
      const venue = await VenueModel.findById(venueId);
      const venueName = venue?.name || "Scan & Dine Kitchen";
      const printableItems = order.items;
      const timestamp = new Date().toLocaleString();
      const divider = "------------------------------------------\n";
      const doubleDivider = "==========================================\n";
      let formattedText = `${doubleDivider}          ${venueName.toUpperCase()}\n          KITCHEN ORDER TICKET (KOT)\n${doubleDivider}ORDER : #${order._id}    TABLE: ${order.tableNumber}\nDATE  : ${timestamp}\n${divider}`;
      for (const item of printableItems) {
        formattedText += `[${item.quantity}x] ${item.name}\n`;
        for (const option of item.selectedOptions ?? []) formattedText += `     + ${option.choiceLabel}\n`;
        if (item.notes) formattedText += `     * NOTE: ${item.notes}\n`;
      }
      formattedText += `${divider}Total Items: ${printableItems.reduce((sum, item) => sum + item.quantity, 0)}\n${doubleDivider}`;
      const slip: KOTPrintSlip = {
        venueName,
        orderNumber: order._id,
        tableNumber: order.tableNumber,
        stationTag,
        timestamp,
        items: printableItems.map((item) => ({
          quantity: item.quantity,
          name: item.name,
          modifiers: item.selectedOptions?.map((option) => option.choiceLabel) ?? [],
          specialInstructions: item.notes,
        })),
        formattedText,
      };
      await publishEvent(EventChannels.KOT_PRINT_REQUESTED, {
        venueId,
        orderId: order._id,
        orderNumber: order._id,
        tableNumber: order.tableNumber,
        stationTag: stationTag || "ALL",
        slip,
        timestamp: new Date().toISOString(),
      });
      return slip;
    }
    const order = await OrderModel.findOne({ _id: orderId, venueId });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order ticket"));
    }

    const venue = await VenueModel.findById(venueId);
    const venueName = venue?.name || 'Scan & Dine Kitchen';

    // Filter items if printing for a specific station printer
    const printableItems = stationTag
      ? order.items.filter((i) => !i.stationTag || i.stationTag === stationTag)
      : order.items;

    const timestamp = new Date().toLocaleString();
    const divider = '------------------------------------------\n';
    const doubleDivider = '==========================================\n';

    let formattedText = '';
    formattedText += doubleDivider;
    formattedText += `          ${venueName.toUpperCase()}\n`;
    formattedText += `          KITCHEN ORDER TICKET (KOT)\n`;
    formattedText += doubleDivider;
    formattedText += `ORDER : #${order.orderNumber}    TABLE: ${order.tableNumber || 'N/A'}\n`;
    formattedText += `TYPE  : ${order.orderType}    STATION: ${stationTag || 'ALL'}\n`;
    formattedText += `DATE  : ${timestamp}\n`;
    formattedText += divider;

    printableItems.forEach((item) => {
      formattedText += `[${item.quantity}x] ${item.name}\n`;
      if (item.modifiersSelected && item.modifiersSelected.length > 0) {
        item.modifiersSelected.forEach((m) => {
          formattedText += `     + ${m.optionName}\n`;
        });
      }
      if (item.specialInstructions) {
        formattedText += `     * NOTE: ${item.specialInstructions}\n`;
      }
    });

    formattedText += divider;
    formattedText += `Total Items: ${printableItems.reduce((acc, i) => acc + i.quantity, 0)}\n`;
    formattedText += doubleDivider;

    const slip: KOTPrintSlip = {
      venueName,
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber || 'N/A',
      stationTag,
      timestamp,
      items: printableItems.map((i) => ({
        quantity: i.quantity,
        name: i.name,
        modifiers: i.modifiersSelected.map((m) => m.optionName),
        specialInstructions: i.specialInstructions,
      })),
      formattedText,
    };

    // Dispatch print event for local Print Agent or cloud thermal printer
    await publishEvent(EventChannels.KOT_PRINT_REQUESTED, {
      venueId,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      stationTag: stationTag || 'ALL',
      slip,
      timestamp: new Date().toISOString(),
    });

    return slip;
  }

  /**
   * Kitchen Quick-Access: List menu items and their stock availability.
   */
  static async getItemAvailability(venueId: string) {
    if (await hasEnabledBillingConnection(venueId)) {
      const { products, totalCount } = await BillingService.products(venueId, { limit: 100 });
      return { items: products, totalCount };
    }
    const items = await MenuItemModel.find({ venueId, deletedAt: null })
      .select("name price isAvailable stationTag categoryId media")
      .sort({ isAvailable: 1, name: 1 });
    return { items, totalCount: items.length };
  }

  /**
   * Kitchen Quick-Access: Instantly toggle item in-stock / out-of-stock availability.
   */
  static async toggleItemAvailability(venueId: string, itemId: string, isAvailable: boolean) {
    if (await hasEnabledBillingConnection(venueId)) {
      const current = await BillingService.product(venueId, itemId);
      if (current.isAvailable !== isAvailable) await BillingService.toggleAvailability(venueId, itemId);
      return BillingService.product(venueId, itemId);
    }
    const item = await MenuItemModel.findOne({ _id: itemId, venueId, deletedAt: null });
    if (!item) {
      throw AppError.notFound(errorMessage.notFound("Menu item"));
    }

    item.isAvailable = isAvailable;
    await item.save();

    const event = isAvailable ? EventChannels.ITEM_RESTOCKED : EventChannels.ITEM_OUT_OF_STOCK;
    await publishEvent(event, {
      venueId,
      menuItemId: item._id.toString(),
      isAvailable: item.isAvailable,
      timestamp: new Date().toISOString(),
    });

    return item;
  }
}
