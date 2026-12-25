import { Request, Response } from "express";
import { OrderService } from "./order.service.js";
import { publishEvent, EventChannels } from "@scan-and-dine/event-bus";
import { asyncHandler, responseUtils, successMessage } from "../../../shared/middlewares/index.js";
import { CustomerService } from "../../auth/customers/customer.service.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";

export class OrderController {
  static createOrder = asyncHandler(async (req: Request, res: Response) => {
    const venueId = req.venueId!;
    let sessionToken: string | undefined;
    let customerUUID = req.customerUUID;
    if (!customerUUID) {
      if (!req.body.name || !req.body.countryCode || !req.body.phoneNumber) {
        throw AppError.badRequest(errorMessage.isRequired("Name, country code and phone number"));
      }
      if (await hasEnabledBillingConnection(venueId)) {
        return BillingService.unsupportedOperation("guest order history");
      }
      const session = await CustomerService.registerOrGetDevice(req.body.phoneNumber, req.body.countryCode, req.body.name);
      customerUUID = session.deviceUUID;
      sessionToken = session.sessionToken;
    }
    const data = await OrderService.createOrder(venueId, {
      ...req.body,
      customerUUID,
    });
    res.setHeader("Cache-Control", "no-store");
    return responseUtils.success(res, {
      data: sessionToken && "toObject" in data ? { ...data.toObject(), sessionToken } : data,
      message: successMessage.orderCreated,
      status: 201,
    });
  });

  static getCustomerHistory = asyncHandler(async (req: Request, res: Response) => {
    const data = await OrderService.getOrdersByCustomer(req.venueId!, req.customerUUID!);
    res.setHeader("Cache-Control", "no-store");
    return responseUtils.success(res, { data, message: successMessage.dataFetched, status: 200 });
  });

  static updateStatus = asyncHandler(async (req: Request, res: Response) => {
    const venueId = req.venueId!;
    const { status, version } = req.body;
    const data = await OrderService.updateStatus(venueId, req.params.id as string, status, version);
    return responseUtils.success(res, {
      data,
      message: successMessage.orderStatusUpdated,
      status: 200,
    });
  });

  static getOrder = asyncHandler(async (req: Request, res: Response) => {
    const venueId = req.venueId!;
    const data = await OrderService.getOrderById(
      venueId,
      req.params.id as string,
      req.customerUUID!,
    );
    return responseUtils.success(res, {
      data,
      message: successMessage.dataFetched,
      status: 200,
    });
  });

  static listOrders = asyncHandler(async (req: Request, res: Response) => {
    const venueId = req.venueId!;
    const data = await OrderService.listOrdersByVenue(venueId, req.query);
    return responseUtils.success(res, {
      data,
      message: successMessage.fetched("Orders"),
      status: 200,
    });
  });

  static callWaiter = asyncHandler(async (req: Request, res: Response) => {
    const venueId = req.venueId!;
    const { tableNumber, type } = req.body;

    await publishEvent(EventChannels.TABLE_CALL_WAITER, {
      venueId,
      tableNumber,
      type: type || 'ASSISTANCE',
      timestamp: new Date().toISOString(),
    });

    return responseUtils.success(res, {
      message: successMessage.waiterCalled,
      status: 200,
    });
  });
}

