import type { z } from "zod";
import {
  BillingConnectionModel,
  type IBillingConnectionDocument,
} from "./billing.model.js";
import { assertBillingAccess } from "./billing.config.js";
import { encryptBillingCredentials } from "./billing.utils.js";
import type { billingConnectionBody } from "./billing.validation.js";

const metadata = (connection: IBillingConnectionDocument | null) =>
  connection
    ? {
        configured: true,
        provider: connection.provider,
        enabled: connection.enabled,
        restaurantId: connection.restaurantId ?? null,
        updatedAt: connection.updatedAt,
      }
    : { configured: false, enabled: false };

export class BillingConnectionService {
  static async get(venueId: string) {
    return metadata(
      await BillingConnectionModel.findOne({ venueId, deletedAt: null }).select(
        "provider enabled restaurantId updatedAt",
      ),
    );
  }

  static async save(
    venueId: string,
    input: z.infer<typeof billingConnectionBody>,
  ) {
    await assertBillingAccess(venueId);
    const credentialsCiphertext = await encryptBillingCredentials(
      { apiKey: input.apiKey, hmacSecret: input.hmacSecret },
      venueId,
    );
    const saved = await BillingConnectionModel.findOneAndUpdate(
      { venueId, deletedAt: null },
      {
        $set: {
          provider: input.provider,
          enabled: input.enabled,
          restaurantId: input.restaurantId ?? null,
          credentialsCiphertext,
        },
        $setOnInsert: { venueId, deletedAt: null },
      },
      { upsert: true, new: true, runValidators: true },
    );
    return metadata(saved);
  }

  static async disconnect(venueId: string) {
    // Removing credentials remains possible after a downgrade or cancelled subscription.
    await BillingConnectionModel.findOneAndUpdate(
      { venueId, deletedAt: null },
      {
        $set: { enabled: false, deletedAt: new Date() },
        $unset: { credentialsCiphertext: 1 },
      },
    );
    return { configured: false, enabled: false };
  }
}
