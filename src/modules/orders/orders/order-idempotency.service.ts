import { createHash, createHmac } from "node:crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { config } from "../../../config/env.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";
import { CustomerService } from "../../auth/customers/customer.service.js";
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";
import { OrderModel } from "./order.model.js";
import { OrderService } from "./order.service.js";
import { OrderIdempotencyModel } from "./order-idempotency.model.js";
import { orderIdempotencyKeySchema, type CreateOrderInput } from "./order.validation.js";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, entry]) => [key, canonicalize(entry)]));
  }
  return value;
}

function digest(value: string): string {
  if (!config.jwt.secret) throw AppError.internal(errorMessage.internalServerError);
  return createHmac("sha256", config.jwt.secret).update(value).digest("hex");
}

export class OrderIdempotencyService {
  private static async replayOrder(
    venueId: string,
    recordId: string,
    requestHash: string,
    customerUUID: string | undefined,
  ) {
    const existing = await OrderIdempotencyModel.findOne({ _id: recordId, venueId }).lean();
    if (!existing || existing.requestHash !== requestHash) throw AppError.conflict(errorMessage.orderRequestKeyConflict);
    if (existing.status !== "COMPLETED" || !existing.customerUUID || !existing.orderId || !existing.source) {
      throw AppError.conflict(errorMessage.orderRequestInProgress);
    }
    if (customerUUID ? customerUUID !== existing.customerUUID : !existing.createdGuest) {
      throw AppError.unauthorized(errorMessage.unauthorized);
    }
    const order = existing.source === "LOCAL"
      ? await OrderModel.findOne({ _id: existing.orderId, venueId, customerUUID: existing.customerUUID, deletedAt: null })
      : await BillingService.order(venueId, existing.orderId);
    if (!order) throw AppError.notFound(errorMessage.notFound("Order"));
    const sessionToken = !customerUUID && existing.createdGuest
      ? await CustomerService.reissueCustomerSession(existing.customerUUID, existing.sessionExpiresAt ?? 0)
      : undefined;
    return { order, sessionToken };
  }

  static async createOrder(venueId: string, input: CreateOrderInput, customerUUID: string | undefined, rawKey: string | undefined) {
    const key = orderIdempotencyKeySchema.parse(rawKey).toLowerCase();
    // MongoDB treats ObjectId hex case-insensitively; normalize it for reservation scope too.
    if (/^[0-9a-f]{24}$/i.test(venueId)) venueId = venueId.toLowerCase();
    if (!customerUUID && (!input.name || !input.countryCode || !input.phoneNumber)) {
      throw AppError.badRequest(errorMessage.isRequired("Name, country code and phone number"));
    }
    if (!customerUUID && await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("guest order history");
    }
    // UUID v4 keys have high entropy. The stable hash continues to identify reservations
    // if the signing secret is rotated, avoiding duplicate writes across rotation.
    const recordId = createHash("sha256").update(JSON.stringify([venueId, key])).digest("hex");
    const requestHash = digest(`order-body:${JSON.stringify(canonicalize(input))}`);
    try {
      await OrderIdempotencyModel.create({ _id: recordId, venueId, requestHash, status: "PROCESSING", createdGuest: !customerUUID, customerUUID });
    } catch (error: unknown) {
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
      return this.replayOrder(venueId, recordId, requestHash, customerUUID);
    }

    // Never release a reservation after an uncertain failure: an order or provider write may
    // already exist. A repeated key is held for reconciliation instead of creating another order.
    let sessionToken: string | undefined;
    if (!customerUUID) {
      const session = await CustomerService.registerOrGetDevice(input.phoneNumber, input.countryCode, input.name);
      customerUUID = session.deviceUUID;
      sessionToken = session.sessionToken;
      const payload = jwt.verify(sessionToken, config.jwt.secret!) as JwtPayload;
      if (typeof payload.exp !== "number") throw AppError.internal(errorMessage.internalServerError);
      // Persist the new guest identity before the order write for reconciliation.
      const reserved = await OrderIdempotencyModel.updateOne(
        { _id: recordId, venueId, status: "PROCESSING" },
        { $set: { customerUUID, sessionExpiresAt: payload.exp } },
      );
      if (reserved.matchedCount !== 1) throw AppError.conflict(errorMessage.orderRequestInProgress);
    }
    const order = await OrderService.createOrder(venueId, { ...input, customerUUID });
    const source = "toObject" in order ? "LOCAL" : "BILLING";
    const updated = await OrderIdempotencyModel.updateOne(
      { _id: recordId, venueId, status: "PROCESSING" },
      { $set: { status: "COMPLETED", customerUUID, orderId: order._id.toString(), source } },
    );
    if (updated.matchedCount !== 1) throw AppError.conflict(errorMessage.orderRequestInProgress);
    return { order, sessionToken };
  }
}
