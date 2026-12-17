import type { z } from "zod";
import type {
  billingOrderBody,
  billingEditBody,
  billingStatusBody,
  billingTableBody,
} from "./billing.validation.js";

export interface BillingConnection {
  venueId: string;
  baseUrl: string;
  apiKey: string;
  hmacSecret: string;
  restaurantId?: string;
  timeoutMs: number;
}
export type BillingQuery = Record<
  string,
  string | number | boolean | undefined
>;
export type BillingMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type BillingCreateOrder = z.infer<typeof billingOrderBody>;
export type BillingEditOrder = z.infer<typeof billingEditBody>;
export type BillingUpdateStatus = z.infer<typeof billingStatusBody>;
export type BillingUpdateTable = z.infer<typeof billingTableBody>;

export interface BillingProvider {
  request<T>(
    method: BillingMethod,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
    query?: BillingQuery,
  ): Promise<T>;
}
