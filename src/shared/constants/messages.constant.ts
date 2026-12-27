import { APIError } from "../middlewares/app-error.js";

/**
 * Centralized Application Messages & Reusable Message Builders
 *
 * Rules:
 * 1. Pass the entity/field name first to reusable builder functions (e.g., errorMessage.notFound("Order")).
 * 2. Every string literal is strictly written in double quotes ("").
 */

export const errorMessage = {
  // ── REUSABLE MESSAGE BUILDERS (Pass entity / field name first) ──
  notFound: (field: string = "Resource"): string => `${field} not found`,
  alreadyExists: (field: string = "Resource"): string => `${field} already exists`,
  isRequired: (field: string = "Field"): string => `${field} is required`,
  invalid: (field: string = "Value"): string => `Invalid ${field} provided`,
  invalidEnum: (field: string): string => `Invalid ${field} enum value`,
  exactDigits: (field: string, length: number): string => `${field} must be exactly ${length} digits`,
  inactive: (field: string = "Account"): string => `${field} is currently inactive`,
  alreadyCompleted: (field: string = "Operation"): string => `This ${field.toLowerCase()} has already been completed`,
  alreadyCancelled: (field: string = "Order"): string => `This ${field.toLowerCase()} has already been cancelled`,
  alreadyVoided: (field: string = "Order"): string => `This ${field.toLowerCase()} has already been voided`,
  accessDenied: (field: string = "Resource"): string => `You do not have access to this ${field.toLowerCase()}`,
  featureLocked: (feature: string = "Feature"): string => `Module locked: Feature "${feature}" is not enabled on this venue subscription plan.`,
  itemIndexNotFound: (index: number): string => `Item index ${index} does not exist in order`,
  minOrderValueRequired: (min: number): string => `Minimum order total of $${min} required for this coupon`,
  insufficientAmount: (received: number, owed: number): string => `Amount received ($${received}) is less than total owed ($${owed})`,

  // ── STATIC GENERIC & SECURITY ERRORS ──
  internalServerError: "An unexpected internal server error occurred",
  badRequest: "Bad request. Please verify your input",
  unauthorized: "Authentication required to access this resource",
  forbidden: "You do not have permission to perform this action",
  invalidCredentials: "The email or password entered is incorrect",
  invalidPin: "Invalid 6-digit PIN entered",
  tokenExpired: "Session token has expired. Please sign in again",
  sessionExpired: "Active session has expired",
  cartEmpty: "Your cart is empty. Please add items before checking out",
  cartSessionNotFound: "Active cart session not found",
  paymentFailed: "Payment processing failed. Please try again",
  storeNotAvailable: "Store is currently not available or closed",
  subscriptionPastDue: "Subscription payment is past due. Please update your billing information.",
  subscriptionCancelled: "Subscription is cancelled. Please resubscribe to continue using the platform.",
  tableOccupied: "Table is currently occupied",
  outsideGeofence: "You must be physically present at the venue to place an order",
  validationFailed: "Input validation failed",
  modifierRequired: "A required modifier selection is missing",
  accountDeactivated: "Your account is deactivated. Contact venue administrator",
  accountLocked: "Account temporarily locked due to multiple failed login attempts. Please try again later",
  passwordNotConfigured: "Password is not configured for this account",
  activeShiftInProgress: "An active shift is already in progress for this staff member",
  noActiveShift: "No active shift found to clock out",
  emailInUse: "A user with this email already exists in this venue",
  skuAlreadyExists: "An inventory item with this SKU already exists",
  promoCodeAlreadyExists: "A promo code with this name already exists",
  couponExpired: "This coupon code has expired",
  couponLimitReached: "This coupon has reached its maximum redemption limit",
  invalidCoupon: "Invalid or expired coupon code",
  cannotRefundFailed: "Cannot refund a failed transaction",
  undoReadyTicketsOnly: "Can only undo tickets that were marked READY",
  concurrencyConflict: "Concurrency conflict: Order was updated by another staff member. Please refresh.",
  billingUnavailable: "Billing server is unavailable. Check the order state before retrying a write request",
  billingConnectionRequired: "Please connect billing integration before managing tables",
  billingTimeout: "Billing request timed out. Check the order state before retrying a write request",
  billingRejected: "Billing server rejected the request",
  billingSettlementConfirmation: "Confirm settlement explicitly before marking bills paid",
  billingOrderLocked: "Settled orders cannot be changed and only new unpaid orders can be edited",
  orderRequestInProgress: "This order request is being processed or needs reconciliation. Check order history before retrying.",
  orderRequestKeyConflict: "This idempotency key was already used for a different order request",
  orderIdempotencyKeyInvalid: "Idempotency-Key must be a randomly generated UUID v4",
} as const;

export const successMessage = {
  // ── REUSABLE MESSAGE BUILDERS (Pass entity / field name first) ──
  fetched: (field: string = "Data"): string => `${field} fetched successfully`,
  created: (field: string = "Resource"): string => `${field} created successfully`,
  updated: (field: string = "Resource"): string => `${field} updated successfully`,
  deleted: (field: string = "Resource"): string => `${field} deleted successfully`,
  cleared: (field: string = "Resource"): string => `${field} cleared successfully`,
  statusUpdated: (field: string = "Status"): string => `${field} status updated successfully`,
  verified: (field: string = "Input"): string => `${field} verified successfully`,

  // ── STATIC COMMON SYSTEM SUCCESS MESSAGES ──
  dataFetched: "Data fetched successfully",
  operationSuccess: "Operation completed successfully",
  orderCreated: "Order created successfully",
  orderStatusUpdated: "Order status updated successfully",
  orderCancelled: "Order cancelled successfully",
  orderVoided: "Order voided with manager approval",
  foodServed: "Order marked as served successfully",
  refundProcessed: "Refund processed successfully",
  loginSuccess: "Logged in successfully",
  logoutSuccess: "Logged out successfully",
  pinVerified: "PIN verified successfully",
  clockedIn: "Clocked in successfully",
  clockedOut: "Clocked out successfully",
  staffCreated: "Staff member created successfully",
  staffUpdated: "Staff member updated successfully",
  categoryCreated: "Menu category created successfully",
  categoryUpdated: "Menu category updated successfully",
  itemAddedToCart: "Item added to cart successfully",
  cartCleared: "Cart cleared successfully",
  waiterCalled: "Waiter has been called to your table",
  tableStatusUpdated: "Table floor status updated successfully",
  billPrintRequested: "Bill print requested successfully",
  paymentCollected: "Payment collected and table cleared successfully",
  stockUpdated: "Item availability updated successfully",
  itemRestocked: "Item marked as in stock",
  itemOutOfStock: "Item marked as out of stock",
  ticketAdvanced: "KDS ticket advanced successfully",
  ticketReverted: "KDS ticket reverted successfully",
  kdsItemStatusUpdated: "Kitchen station item status updated",
  kotPrinted: "Kitchen order ticket printed successfully",
} as const;

/**
 * AppError backward-compatible subclass of APIError
 */
export class AppError extends APIError {
  public readonly isOperational = true;

  constructor(message: string, statusCode = 500, details?: unknown) {
    super(message, statusCode, undefined, details);
  }

  static badRequest(message = "Bad Request", details?: unknown) {
    return new AppError(message, 400, details);
  }

  static unauthorized(message = "Unauthorized") {
    return new AppError(message, 401);
  }

  static paymentRequired(message = "Payment Required") {
    return new AppError(message, 402);
  }

  static forbidden(message = "Forbidden") {
    return new AppError(message, 403);
  }

  static notFound(message = "Not Found") {
    return new AppError(message, 404);
  }

  static conflict(message = "Conflict", details?: unknown) {
    return new AppError(message, 409, details);
  }

  static internal(message = "Internal Server Error") {
    return new AppError(message, 500);
  }
}

