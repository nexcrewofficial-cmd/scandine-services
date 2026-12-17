import { createHmac } from "node:crypto";
import type { z } from "zod";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";
import { errorMessage } from "../../../shared/constants/messages.constant.js";
import { config } from "../../../config/env.js";
import type {
  BillingConnection,
  BillingMethod,
  BillingProvider,
  BillingQuery,
} from "./billing.interface.js";

export class HmacBillingProvider implements BillingProvider {
  constructor(
    private readonly connection: BillingConnection,
    private readonly transport: typeof fetch = fetch,
  ) {}

  async request<T>(
    method: BillingMethod,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
    query: BillingQuery = {},
  ): Promise<T> {
    const url = new URL(
      `${this.connection.baseUrl.replace(/\/$/, "")}/${path}`,
    );
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const rawBody = body === undefined ? "" : JSON.stringify(body);
    const timestamp = Date.now().toString();
    const restaurantId = this.connection.restaurantId || "";
    const signature = createHmac("sha256", this.connection.hmacSecret)
      .update(
        `${timestamp}.${restaurantId}.${method}.${url.pathname}${url.search}.${rawBody}`,
      )
      .digest("hex");
    const maskedApiKey =
      this.connection.apiKey.length > 8
        ? `${this.connection.apiKey.slice(0, 4)}...${this.connection.apiKey.slice(-4)}`
        : "<configured; masked>";
    if (config.billing.debug) {
      console.info("[Billing Debug] Outbound request", {
        method,
        url: url.toString(),
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": maskedApiKey,
          "X-Timestamp": timestamp,
          "X-Signature": "<generated; redacted>",
          "X-Restaurant-Id": restaurantId || "<omitted>",
        },
        body: path.startsWith("orders") ? "<omitted for privacy>" : rawBody,
      });
    }
    let response: Response;
    let responseText = "";
    try {
      response = await this.transport(url, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(this.connection.timeoutMs),
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": this.connection.apiKey,
          "X-Timestamp": timestamp,
          "X-Signature": signature,
          ...(restaurantId ? { "X-Restaurant-Id": restaurantId } : {}),
        },
        ...(body !== undefined ? { body: rawBody } : {}),
      });
      responseText = await response.text();
      if (config.billing.debug) {
        console.info("[Billing Debug] Provider response", {
          url: url.toString(),
          status: response.status,
          statusText: response.statusText,
          body: path.startsWith("orders")
            ? "<omitted for privacy>"
            : responseText || "<empty response body>",
        });
      }
    } catch (error) {
      console.error(
        "Billing request failed before a response was received",
        error,
      );
      const timeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      return await generateAPIError(
        timeout ? errorMessage.billingTimeout : errorMessage.billingUnavailable,
        timeout ? 504 : 502,
      );
    }

    let payload: unknown;
    if (responseText) {
      try {
        payload = JSON.parse(responseText);
      } catch {
        console.error(
          `Billing server returned HTTP ${response.status} ${response.statusText}`,
        );
        console.error("Billing server response body (raw):");
        console.error(responseText);
        return await generateAPIError(
          errorMessage.invalid("Billing response"),
          502,
        );
      }
    }
    if (!response.ok) {
      console.error(
        `Billing server returned HTTP ${response.status} ${response.statusText}`,
      );
      console.error("Billing server response body (raw):");
      console.error(responseText || "<empty response body>");
      const safeStatus = [400, 403, 404, 409, 422, 429].includes(
        response.status,
      )
        ? response.status
        : 502;
      const activeOrdersCount =
        typeof payload === "object" &&
        payload !== null &&
        "activeOrdersCount" in payload &&
        typeof payload.activeOrdersCount === "number"
          ? payload.activeOrdersCount
          : undefined;
      return await generateAPIError(
        errorMessage.billingRejected,
        safeStatus,
        undefined,
        activeOrdersCount === undefined ? undefined : { activeOrdersCount },
      );
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      console.error(
        `Billing server returned HTTP ${response.status} ${response.statusText}`,
      );
      console.error("Billing server response body (raw):");
      console.error(responseText || "<empty response body>");
      return await generateAPIError(
        errorMessage.invalid("Billing response"),
        502,
      );
    }
    return parsed.data;
  }
}
