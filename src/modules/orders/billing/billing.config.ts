import { z } from "zod";
import { config } from "../../../config/env.js";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";
import { errorMessage } from "../../../shared/constants/messages.constant.js";
import { VenueModel } from "../../menu/venues/venue.model.js";
import {
  SubscriptionTier,
  SubscriptionStatus,
} from "../../menu/venues/venue.enum.js";
import { BillingConnectionModel } from "./billing.model.js";
import { decryptBillingCredentials } from "./billing.utils.js";
import type { BillingConnection } from "./billing.interface.js";

export async function hasEnabledBillingConnection(
  venueId: string,
): Promise<boolean> {
  const saved = await BillingConnectionModel.findOne({
    venueId,
    deletedAt: null,
  }).select("+credentialsCiphertext");
  return Boolean(saved?.enabled && saved.credentialsCiphertext);
}

export async function assertBillingAccess(venueId: string): Promise<void> {
  const venue = await VenueModel.findOne({
    _id: venueId,
    deletedAt: null,
    isActive: true,
  }).select("subscriptionTier subscriptionStatus");
  if (!venue)
    return await generateAPIError(errorMessage.accessDenied("Venue"), 403);
  if (venue.subscriptionStatus === SubscriptionStatus.PAST_DUE) {
    return await generateAPIError(errorMessage.subscriptionPastDue, 402);
  }
  if (venue.subscriptionStatus === SubscriptionStatus.CANCELLED) {
    return await generateAPIError(errorMessage.subscriptionCancelled, 402);
  }
  if (
    ![SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL].includes(
      venue.subscriptionStatus,
    )
  ) {
    return await generateAPIError(errorMessage.forbidden, 403);
  }
  if (
    ![SubscriptionTier.PRO, SubscriptionTier.ENTERPRISE].includes(
      venue.subscriptionTier,
    )
  ) {
    return await generateAPIError(
      errorMessage.featureLocked("Billing integration"),
      403,
    );
  }
}

export async function resolveBillingConnection(
  venueId: string,
): Promise<BillingConnection> {
  // Read the current plan on every request; stale JWT claims cannot bypass downgrades.
  await assertBillingAccess(venueId);
  const saved = await BillingConnectionModel.findOne({
    venueId,
    deletedAt: null,
  }).select("+credentialsCiphertext");
  if (!saved?.enabled)
    return await generateAPIError(
      errorMessage.billingConnectionRequired,
      409,
    );
  if (!saved.credentialsCiphertext)
    return await generateAPIError(
      errorMessage.billingConnectionRequired,
      409,
    );
  const server = z
    .object({
      baseUrl: z.string().url(),
      timeoutMs: z.coerce.number().int().min(100).max(60000),
    })
    .safeParse(config.billing);
  if (!server.success)
    return await generateAPIError(
      errorMessage.invalid("Billing server configuration"),
      503,
    );
  const url = new URL(server.data.baseUrl);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname.replace(/\/$/, "") !== "/api/integration" ||
    (url.protocol !== "https:" &&
      !(config.nodeEnv !== "production" && url.protocol === "http:"))
  ) {
    return await generateAPIError(
      errorMessage.invalid("Billing server URL"),
      503,
    );
  }
  const credentials = await decryptBillingCredentials(
    saved.credentialsCiphertext,
    venueId,
  );
  return {
    venueId,
    baseUrl: server.data.baseUrl,
    timeoutMs: server.data.timeoutMs,
    restaurantId: saved.restaurantId || undefined,
    ...credentials,
  };
}
