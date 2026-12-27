import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { calculateOrderFinancials, priceOrderItems } from "../orders/order-pricing.service.js";
import { OrderModel, IOrderDocument } from "../orders/order.model.js";
import { nextOrderSequence } from "../orders/order-counter.model.js";
import { CartModel } from "../cart/cart.model.js";
import { TransactionModel } from "../transactions/transaction.model.js";
import { UserModel, IUserDocument } from "../../auth/users/user.model.js";
import { MenuItemModel } from "../../menu/menu-items/menu-item.model.js";
import { VenueModel } from "../../menu/venues/venue.model.js";
import { TableModel } from "../../menu/tables/table.model.js";
import { AppError, errorMessage } from "../../../shared/middlewares/index.js";
import {
  OrderStatus,
  OrderType,
  PaymentStatus,
  PaymentMethod,
  KdsItemStatus,
  TransactionType,
  TransactionStatus,
  UserRole,
  ListResult,
} from "@scan-and-dine/shared-types";
import { publishEvent, EventChannels } from "../../../shared/event-bus/index.js";
import {
  TableFloorMapItem,
  TableFloorStatus,
  ManualOrderDTO,
  VoidOrderDTO,
} from "./waiter.interface.js";
import { IOrderItem } from "../orders/order.interface.js";
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";
import type { BillingOrderResponse } from "../billing/billing.validation.js";

export class WaiterService {
  /**
   * Live Floor Map: Aggregates active tables and calculates real-time color-coded statuses.
   * Empty (Grey), Browsing (Purple), Cooking (Yellow), Ready to Serve (Green), Unpaid (Red).
   */
  static async getLiveFloorMap(venueId: string): Promise<ListResult<"tables", TableFloorMapItem>> {
    if (await hasEnabledBillingConnection(venueId)) {
      const [{ tables: providerTables }, { orders }] = await Promise.all([
        BillingService.tables(venueId, { active: true }),
        BillingService.orders(venueId, { status: "active", limit: 100 }),
      ]);
      const activeOrders = new Map(orders.map((order) => [order.tableNumber, order]));
      const tables: TableFloorMapItem[] = providerTables.map((table) => {
        const order = activeOrders.get(table.tableNumber);
        const status: TableFloorStatus = order
          ? order.status === "ready" ? "READY_TO_SERVE" : "COOKING"
          : table.status === "occupied" ? "UNPAID" : "EMPTY";
        return {
          tableNumber: table.tableNumber,
          status,
          ...(order ? {
            orderId: order._id,
            orderNumber: order._id,
            itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
            grandTotal: order.totalAmount,
            paymentStatus: order.paymentStatus as PaymentStatus,
            lastActivityAt: order.updatedAt,
          } : {}),
        };
      });
      return { tables, totalCount: tables.length };
    }
    // 1. Fetch active orders
    const activeOrders = await OrderModel.find({
      venueId,
      status: {
        $in: [
          OrderStatus.SENT_TO_KITCHEN,
          OrderStatus.PREPARING,
          OrderStatus.READY,
          OrderStatus.SERVED,
        ],
      },
      deletedAt: null,
    })
      .populate('serverStaffId', 'firstName lastName')
      .sort({ tableNumber: 1 });

    // 2. Fetch active carts that have items but no order placed yet
    const activeCarts = await CartModel.find({
      venueId,
      tableNumber: { $exists: true, $ne: '' },
      'items.0': { $exists: true },
    });

    const configuredTables = await TableModel.find({ venueId, isDelete: false, isActive: true })
      .select("tableNumber")
      .sort({ tableNumber: 1 });
    const now = Date.now();
    const tableMap = new Map<string, TableFloorMapItem>(
      configuredTables.map((table) => [table.tableNumber, { tableNumber: table.tableNumber, status: "EMPTY" }]),
    );

    // Process active orders first
    for (const order of activeOrders) {
      if (!order.tableNumber) continue;

      let status: TableFloorStatus = 'COOKING';
      if (order.status === OrderStatus.READY) {
        status = 'READY_TO_SERVE'; // Green: kitchen finished cooking
      } else if (order.status === OrderStatus.SERVED && order.paymentStatus === PaymentStatus.UNPAID) {
        status = 'UNPAID'; // Red: customer finished meal, pay later cash pending
      } else if (order.status === OrderStatus.SERVED && order.paymentStatus === PaymentStatus.PAID) {
        status = 'EMPTY'; // Can be cleared
      }

      const placedMs = order.timing.placedAt ? new Date(order.timing.placedAt).getTime() : now;
      const seatedMinutes = Math.max(0, Math.floor((now - placedMs) / (1000 * 60)));

      const serverUser = order.serverStaffId as unknown as Pick<IUserDocument, "firstName" | "lastName"> | null;
      const serverStaffName = serverUser
        ? `${serverUser.firstName || ''} ${serverUser.lastName || ''}`.trim()
        : undefined;

      tableMap.set(order.tableNumber, {
        tableNumber: order.tableNumber,
        status,
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        seatedMinutes,
        itemCount: order.items.reduce((acc, i) => acc + i.quantity, 0),
        grandTotal: order.financials.grandTotal,
        paymentStatus: order.paymentStatus,
        serverStaffId: order.serverStaffId?.toString(),
        serverStaffName,
        placedAt: order.timing.placedAt?.toISOString(),
        lastActivityAt: order.updatedAt?.toISOString(),
      });
    }

    // Process browsing tables (active cart sessions with no order yet)
    for (const cart of activeCarts) {
      if (!cart.tableNumber || tableMap.get(cart.tableNumber)?.orderId) continue;

      tableMap.set(cart.tableNumber, {
        tableNumber: cart.tableNumber,
        status: 'BROWSING', // Purple
        itemCount: cart.items.reduce((acc, i) => acc + i.quantity, 0),
        lastActivityAt: cart.updatedAt?.toISOString(),
      });
    }

    // Return tables sorted numerically or alphabetically
    const tables = Array.from(tableMap.values()).sort((a, b) => {
      const numA = parseInt(a.tableNumber, 10);
      const numB = parseInt(b.tableNumber, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.tableNumber.localeCompare(b.tableNumber);
    });
    return { tables, totalCount: tables.length };
  }

  /**
   * Fetch menu catalog for manual order entry by waitstaff.
   */
  static async getWaiterMenu(venueId: string) {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.products(venueId, { availableOnly: true, limit: 100 });
    }
    const products = await MenuItemModel.find({ venueId, isAvailable: true, deletedAt: null })
      .select("name price categoryId stationTag modifierGroups dietaryTags isAvailable")
      .sort({ categoryId: 1, name: 1 });
    return { products, totalCount: products.length };
  }

  /**
   * Waiter Manual Order Punch (POS fallback / Table service).
   */
  static async punchManualOrder(
    venueId: string,
    waiterUserId: string,
    dto: ManualOrderDTO
  ): Promise<IOrderDocument | BillingOrderResponse> {
    const priced = await priceOrderItems(venueId, dto.items);
    if (await hasEnabledBillingConnection(venueId)) {
      const items = await Promise.all(priced.items.map(async (item) => {
        const product = await BillingService.product(venueId, item.menuItemId);
        const selectedOptions = (item.modifiersSelected ?? []).map((modifier) => {
          const optionId = product.options?.findIndex((group) => group.label === modifier.groupName) ?? -1;
          const choiceId = optionId >= 0
            ? product.options?.[optionId].choices.findIndex((choice) => choice.label === modifier.optionName) ?? -1
            : -1;
          if (optionId < 0 || choiceId < 0) throw AppError.badRequest(errorMessage.invalid("Modifier selection"));
          return { optionId: String(optionId), choiceId: String(choiceId), optionLabel: modifier.groupName, choiceLabel: modifier.optionName, priceModifier: product.options?.[optionId].choices[choiceId].priceModifier ?? 0 };
        });
        return {
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          selectedOptions,
          ...(item.specialInstructions ? { notes: item.specialInstructions } : {}),
        };
      }));
      return BillingService.createOrder(venueId, {
        tableNumber: dto.tableNumber,
        items,
        ...(dto.notes ? { description: dto.notes } : {}),
      }, { userId: waiterUserId, role: UserRole.WAITER, venueId });
    }
    const orderItems = priced.items;
    const financials = calculateOrderFinancials(orderItems, priced.rates);

    // Atomic monotonic waiter order number (prevents duplicate #W-001 across active orders/days)
    const seq = await nextOrderSequence(venueId, "waiter", async () => {
      const existing = await OrderModel.find({ venueId, orderNumber: /^W-\d+$/ })
        .select("orderNumber")
        .lean();
      let maxNum = 0;
      for (const row of existing) {
        const parsed = parseInt(row.orderNumber.replace(/^W-/, ""), 10);
        if (!Number.isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
      return maxNum;
    });
    const orderNumber = `W-${String(seq).padStart(3, "0")}`;

    const order = await OrderModel.create({
      venueId,
      orderNumber,
      tableNumber: dto.tableNumber,
      orderType: OrderType.DINE_IN,
      status: OrderStatus.SENT_TO_KITCHEN,
      items: orderItems,
      financials,
      paymentStatus: PaymentStatus.UNPAID,
      paymentMethod: PaymentMethod.CASH,
      serverStaffId: waiterUserId,
      timing: {
        placedAt: new Date(),
      },
      notes: dto.notes,
      version: 0,
    });

    // Clear any table cart session
    await CartModel.deleteOne({ venueId, tableNumber: dto.tableNumber });

    // Broadcast new order to Kitchen Display (KDS) & Floor Staff
    await publishEvent(EventChannels.ORDER_CREATED, {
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
   * Mark food items as served / delivered to table.
   */
  static async markOrderServed(venueId: string, orderId: string): Promise<IOrderDocument> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("waiter serve status");
    }
    const order = await OrderModel.findOne({ _id: orderId, venueId, deletedAt: null });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order"));
    }

    if (order.status !== OrderStatus.READY) {
      throw AppError.conflict(errorMessage.invalid("Order status transition"));
    }
    order.$where = { status: OrderStatus.READY, version: order.version, deletedAt: null };
    order.version += 1;
    order.status = OrderStatus.SERVED;
    order.timing.servedAt = new Date();

    // If customer already paid online via card, complete the order
    if (order.paymentStatus === PaymentStatus.PAID) {
      order.status = OrderStatus.COMPLETED;
      order.timing.completedAt = new Date();
    }

    await order.save();

    await publishEvent(EventChannels.FOOD_SERVED, {
      venueId,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      status: order.status,
      timestamp: new Date().toISOString(),
    });

    await publishEvent(EventChannels.TABLE_STATUS_CHANGED, {
      venueId,
      tableNumber: order.tableNumber,
      status: order.paymentStatus === PaymentStatus.UNPAID ? 'UNPAID' : 'EMPTY',
      timestamp: new Date().toISOString(),
    });

    return order;
  }

  /**
   * PIN-Protected Void Engine: Prevents employee theft by requiring Manager 4-digit PIN.
   */
  static async voidOrderWithManagerApproval(
    venueId: string,
    orderId: string,
    dto: VoidOrderDTO
  ): Promise<IOrderDocument> {
    // 1. Verify Manager or Admin PIN
    const managers = await UserModel.find({
      venueId,
      role: { $in: [UserRole.MANAGER, UserRole.VENUE_ADMIN, UserRole.SUPER_ADMIN] },
      isActive: true,
      deletedAt: null,
    });

    let approvedManager: IUserDocument | null = null;
    for (const mgr of managers) {
      if (mgr.pinCodeHash) {
        const isMatch = await bcrypt.compare(dto.managerPin, mgr.pinCodeHash);
        if (isMatch) {
          approvedManager = mgr;
          break;
        }
      }
    }

    if (!approvedManager) {
      throw AppError.unauthorized(errorMessage.invalidPin);
    }

    // 2. Void the order
    const order = await OrderModel.findOne({ _id: orderId, venueId, deletedAt: null });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order"));
    }

    if (order.paymentStatus !== PaymentStatus.UNPAID ||
        ![OrderStatus.PENDING_PAYMENT, OrderStatus.SENT_TO_KITCHEN, OrderStatus.PREPARING, OrderStatus.READY].includes(order.status)) {
      throw AppError.conflict(errorMessage.billingOrderLocked);
    }
    order.$where = { status: order.status, paymentStatus: PaymentStatus.UNPAID, version: order.version, deletedAt: null };
    order.version += 1;
    order.status = OrderStatus.CANCELLED;
    order.voidReason = dto.reason;
    order.voidApprovedBy = approvedManager._id.toString();
    order.deletedAt = new Date();

    await order.save();

    // Broadcast void event to KDS and floor staff
    await publishEvent(EventChannels.ORDER_CANCELLED, {
      venueId,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      reason: dto.reason,
      approvedBy: `${approvedManager.firstName} ${approvedManager.lastName}`,
      timestamp: new Date().toISOString(),
    });

    await publishEvent(EventChannels.TABLE_STATUS_CHANGED, {
      venueId,
      tableNumber: order.tableNumber,
      status: 'EMPTY',
      timestamp: new Date().toISOString(),
    });

    return order;
  }

  /**
   * Pay Later Queue: Lists tables awaiting cash collection at table.
   */
  static async getPayLaterQueue(venueId: string) {
    if (await hasEnabledBillingConnection(venueId)) {
      const { orders } = await BillingService.orders(venueId, { status: "active", limit: 100 });
      const unpaidOrders = orders.filter((order) => order.paymentStatus.toLowerCase() !== "paid");
      return { orders: unpaidOrders, totalCount: unpaidOrders.length };
    }
    const orders = await OrderModel.find({
      venueId,
      status: { $in: [OrderStatus.SERVED, OrderStatus.READY] },
      paymentStatus: PaymentStatus.UNPAID,
      deletedAt: null,
    })
      .select("orderNumber tableNumber financials timing status serverStaffId")
      .sort({ "timing.placedAt": 1 });
    return { orders, totalCount: orders.length };
  }

  /**
   * Collect Cash Payment at Table: Settle transaction and complete table session.
   */
  static async collectCashPayment(
    venueId: string,
    orderId: string,
    amountReceived: number
  ): Promise<IOrderDocument> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("waiter cash settlement");
    }
    const session = await mongoose.startSession();
    let order: IOrderDocument | null = null;
    try {
      await session.withTransaction(async () => {
        const current = await OrderModel.findOne({ _id: orderId, venueId, deletedAt: null }).session(session);
        if (!current) throw AppError.notFound(errorMessage.notFound("Order"));
        if (current.paymentStatus !== PaymentStatus.UNPAID ||
            ![OrderStatus.READY, OrderStatus.SERVED].includes(current.status)) {
          throw AppError.conflict(errorMessage.billingOrderLocked);
        }
        if (amountReceived < current.financials.grandTotal) {
          throw AppError.badRequest(errorMessage.insufficientAmount(amountReceived, current.financials.grandTotal));
        }
        const existingCharge = await TransactionModel.exists({
          venueId, orderId, transactionType: TransactionType.CHARGE, status: TransactionStatus.SETTLED,
        }).session(session);
        if (existingCharge) throw AppError.conflict(errorMessage.billingOrderLocked);
        order = await OrderModel.findOneAndUpdate(
          { _id: orderId, venueId, deletedAt: null, paymentStatus: PaymentStatus.UNPAID, status: current.status },
          { $set: { paymentStatus: PaymentStatus.PAID, paymentMethod: PaymentMethod.CASH,
            status: OrderStatus.COMPLETED, "timing.completedAt": new Date() }, $inc: { version: 1 } },
          { new: true, session },
        );
        if (!order) throw AppError.conflict(errorMessage.concurrencyConflict);
        const venue = await VenueModel.findOne({ _id: venueId, deletedAt: null }).session(session);
        if (!venue) throw AppError.notFound(errorMessage.notFound("Venue"));
        await TransactionModel.create([{
          venueId: current.venueId, orderId: current._id, transactionType: TransactionType.CHARGE,
          amount: current.financials.grandTotal, currency: venue.settings?.currency ?? "USD",
          breakdown: { venueRevenue: current.financials.subtotal, platformFee: current.financials.platformFee,
            taxCollected: current.financials.totalTax, tipCollected: current.financials.tipAmount },
          status: TransactionStatus.SETTLED,
        }], { session });
      });
    } finally {
      await session.endSession();
    }
    if (!order) throw AppError.conflict(errorMessage.concurrencyConflict);
    const settledOrder: IOrderDocument = order;

    // Notify floor map table is now free
    await publishEvent(EventChannels.TABLE_STATUS_CHANGED, {
      venueId,
      tableNumber: settledOrder.tableNumber,
      status: 'EMPTY',
      timestamp: new Date().toISOString(),
    });

    return settledOrder;
  }

  /**
   * Remote Bill Print Request: Waiter triggers receipt print on Admin Mini POS.
   */
  static async requestRemoteBillPrint(
    venueId: string,
    orderId: string,
    tableNumber: string
  ) {
    if (await hasEnabledBillingConnection(venueId)) {
      const order = await BillingService.order(venueId, orderId);
      return {
        venueId,
        orderId: order._id,
        orderNumber: order._id,
        tableNumber,
        grandTotal: order.totalAmount,
        items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, total: item.price * item.quantity })),
        timestamp: new Date().toISOString(),
      };
    }
    const order = await OrderModel.findOne({ _id: orderId, venueId });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order"));
    }

    const payload = {
      venueId,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      tableNumber,
      grandTotal: order.financials.grandTotal,
      items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, total: i.itemTotal })),
      timestamp: new Date().toISOString(),
    };

    // Emit event for Admin Mini POS print hub
    await publishEvent(EventChannels.BILL_PRINT_REQUESTED, payload);

    return payload;
  }
}
