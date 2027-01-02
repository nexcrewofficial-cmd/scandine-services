import { FilterQuery } from "mongoose";
import { OrderModel, IOrderDocument } from "./order.model.js";
import { ArchivedOrderModel } from "./order-archive.model.js";
import { OrderUtils } from "./order.utils.js";
import {
  AppError,
  errorMessage,
} from "../../../shared/constants/messages.constant.js";
import {
  OrderStatus,
  PaymentStatus,
  PaymentMethod,
  OrderType,
  OrderQueryFilters,
  ListResult,
} from "@scan-and-dine/shared-types";
import { publishEvent, EventChannels } from "@scan-and-dine/event-bus";
import {
  parsePaginationQuery,
  escapeRegex,
} from "../../../shared/utils/query.util.js";
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";
import type { BillingQuery } from "../billing/billing.interface.js";
import type { BillingOrderResponse } from "../billing/billing.validation.js";
import { calculateOrderFinancials, priceOrderItems } from "./order-pricing.service.js";
import type { CreateOrderInput } from "./order.validation.js";

export class OrderService {
  static async createOrder(
    venueId: string,
    dto: CreateOrderInput & { customerUUID?: string },
  ): Promise<IOrderDocument | BillingOrderResponse> {
    const priced = await priceOrderItems(venueId, dto.items);
    if (await hasEnabledBillingConnection(venueId)) {
      if (!dto.tableNumber) {
        throw AppError.badRequest(errorMessage.isRequired("Table number"));
      }
      const items = await Promise.all(priced.items.map(async (item) => {
        const product = await BillingService.product(venueId, item.menuItemId);
        const selectedOptions = (item.modifiersSelected ?? []).map((modifier) => {
          const optionId = product.options?.findIndex(
            (group) => group.label === modifier.groupName,
          ) ?? -1;
          const choiceId = optionId >= 0
            ? product.options?.[optionId].choices.findIndex(
                (choice) => choice.label === modifier.optionName,
              ) ?? -1
            : -1;
          if (optionId < 0 || choiceId < 0) {
            throw AppError.badRequest(errorMessage.invalid("Modifier selection"));
          }
          return {
            optionId: String(optionId),
            choiceId: String(choiceId),
            optionLabel: modifier.groupName,
            choiceLabel: modifier.optionName,
            priceModifier: product.options?.[optionId].choices[choiceId].priceModifier ?? 0,
          };
        });
        return {
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          selectedOptions,
          ...(item.specialInstructions ? { notes: item.specialInstructions } : {}),
        };
      }));
      return BillingService.createCustomerOrder(venueId, {
        tableNumber: dto.tableNumber,
        items,
        ...(dto.notes ? { description: dto.notes } : {}),
      });
    }
    const financials = calculateOrderFinancials(priced.items, priced.rates);
    const orderNumber = OrderUtils.generateOrderNumber();

    const order = await OrderModel.create({
      venueId,
      customerUUID: dto.customerUUID,
      tableNumber: dto.tableNumber,
      orderType: dto.orderType,
      items: priced.items,
      financials,
      paymentStatus: PaymentStatus.UNPAID,
      paymentMethod: dto.paymentMethod,
      orderNumber,
      status:
        dto.paymentMethod === PaymentMethod.CASH
          ? OrderStatus.SENT_TO_KITCHEN
          : OrderStatus.PENDING_PAYMENT,
      notes: dto.notes,
      version: 0,
    });

    if (order.status === OrderStatus.SENT_TO_KITCHEN) {
      await publishEvent(EventChannels.ORDER_CREATED, {
        venueId,
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        tableNumber: order.tableNumber,
        status: order.status,
      });
    }

    return order;
  }

  // Optimistic Concurrency Control for State Transitions
  static async updateStatus(
    venueId: string,
    orderId: string,
    nextStatus: OrderStatus,
    currentVersion: number,
  ): Promise<IOrderDocument> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("order status update mapping");
    }
    const previous: Partial<Record<OrderStatus, OrderStatus[]>> = {
      [OrderStatus.PREPARING]: [OrderStatus.SENT_TO_KITCHEN],
      [OrderStatus.READY]: [OrderStatus.PREPARING],
      [OrderStatus.SERVED]: [OrderStatus.READY],
    };
    if (!previous[nextStatus]) throw AppError.badRequest(errorMessage.invalid("Order status transition"));
    const order = await OrderModel.findOneAndUpdate(
      { _id: orderId, venueId, version: currentVersion, deletedAt: null, status: { $in: previous[nextStatus] } },
      {
        $set: { status: nextStatus },
        $inc: { version: 1 },
      },
      { new: true },
    );

    if (!order) {
      const existing = await OrderModel.findOne({ _id: orderId, venueId, deletedAt: null })
        .select("status version")
        .lean();
      if (!existing) {
        throw AppError.notFound(errorMessage.notFound("Order"));
      }
      throw AppError.conflict(errorMessage.concurrencyConflict, {
        currentStatus: existing.status,
        currentVersion: existing.version,
        receivedVersion: currentVersion,
        expectedPreviousStatus: previous[nextStatus],
      });
    }

    // Emit event across Redis bus
    await publishEvent(EventChannels.ORDER_STATUS_CHANGED, {
      venueId,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      status: order.status,
    });

    return order;
  }

  static async getOrderById(
    venueId: string,
    orderId: string,
    customerUUID: string,
  ): Promise<IOrderDocument | BillingOrderResponse> {
    if (await hasEnabledBillingConnection(venueId)) {
      throw AppError.notFound(errorMessage.notFound("Order"));
    }
    const order = await OrderModel.findOne({
      _id: orderId,
      venueId,
      customerUUID,
      deletedAt: null,
    });
    if (!order) {
      throw AppError.notFound(errorMessage.notFound("Order"));
    }
    return order;
  }

  static async listOrdersByVenue(
    venueId: string,
    rawQuery: OrderQueryFilters = {},
  ): Promise<
    | ListResult<"orders", IOrderDocument>
    | ListResult<"orders", BillingOrderResponse>
  > {
    if (await hasEnabledBillingConnection(venueId)) {
      const statusMap: Partial<Record<OrderStatus, string>> = {
        [OrderStatus.SENT_TO_KITCHEN]: "new",
        [OrderStatus.PREPARING]: "cooking",
        [OrderStatus.READY]: "ready",
        [OrderStatus.COMPLETED]: "completed",
        [OrderStatus.CANCELLED]: "cancelled",
      };
      const status = rawQuery.status
        ? statusMap[rawQuery.status as OrderStatus]
        : undefined;
      if (rawQuery.status && !status) {
        throw AppError.badRequest(
          errorMessage.invalid("Billing-compatible order status"),
        );
      }
      const query: BillingQuery = {
        page: rawQuery.page,
        limit: rawQuery.limit,
        status,
        tableNumber: rawQuery.tableNumber,
        startDate: rawQuery.startDate?.toString().slice(0, 10),
        endDate: rawQuery.endDate?.toString().slice(0, 10),
        search: rawQuery.search ?? rawQuery.q,
      };
      return BillingService.orders(venueId, query);
    }
    const { limit, skip, hasPaging, search, sort } = parsePaginationQuery(
      rawQuery,
      {
        createdAt: -1,
      },
    );

    const query: FilterQuery<IOrderDocument> = { venueId, deletedAt: null };

    if (rawQuery.status && typeof rawQuery.status === "string") {
      query.status = rawQuery.status as OrderStatus;
    }

    if (rawQuery.paymentStatus && typeof rawQuery.paymentStatus === "string") {
      query.paymentStatus = rawQuery.paymentStatus as PaymentStatus;
    }

    if (rawQuery.paymentMethod && typeof rawQuery.paymentMethod === "string") {
      query.paymentMethod = rawQuery.paymentMethod as PaymentMethod;
    }

    if (rawQuery.orderType && typeof rawQuery.orderType === "string") {
      query.orderType = rawQuery.orderType as OrderType;
    }

    if (rawQuery.tableNumber && typeof rawQuery.tableNumber === "string") {
      query.tableNumber = rawQuery.tableNumber;
    }

    if (rawQuery.customerUUID && typeof rawQuery.customerUUID === "string") {
      query.customerUUID = rawQuery.customerUUID;
    }

    if (rawQuery.startDate || rawQuery.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (rawQuery.startDate) {
        const d = new Date(rawQuery.startDate as string);
        if (!isNaN(d.getTime())) dateFilter.$gte = d;
      }
      if (rawQuery.endDate) {
        const d = new Date(rawQuery.endDate as string);
        if (!isNaN(d.getTime())) dateFilter.$lte = d;
      }
      if (Object.keys(dateFilter).length > 0) {
        query.createdAt = dateFilter;
      }
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      query.$or = [
        { orderNumber: regex },
        { tableNumber: regex },
        { notes: regex },
      ];
    }

    const total = await OrderModel.countDocuments(query);
    const mQuery = OrderModel.find(query).sort(sort);

    if (hasPaging) {
      mQuery.skip(skip).limit(limit);
    }

    const data = await mQuery;

    return {
      orders: data,
      totalCount: total,
    };
  }

  static async getOrdersByCustomer(
    venueId: string,
    customerUUID: string,
  ) {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("guest order history");
    }
    const filter = { venueId, customerUUID, deletedAt: null };
    const projection = "orderNumber tableNumber orderType status items financials paymentStatus paymentMethod timing createdAt updatedAt";
    const [active, archived, activeCount, archivedCount] = await Promise.all([
      OrderModel.find(filter).select(projection).sort({ createdAt: -1 }).limit(100).lean(),
      ArchivedOrderModel.find(filter).select(projection).sort({ createdAt: -1 }).limit(100).lean(),
      OrderModel.countDocuments(filter),
      ArchivedOrderModel.countDocuments(filter),
    ]);
    const orders = [...active, ...archived]
      .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
      .slice(0, 100);
    return { orders, totalCount: activeCount + archivedCount };
  }
}
