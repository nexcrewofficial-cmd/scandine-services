import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { config } from "../../../config/env.js";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";
import { errorMessage } from "../../../shared/constants/messages.constant.js";

const credentialsSchema = z.object({
  apiKey: z.string().min(1),
  hmacSecret: z.string().min(1),
});
type Credentials = z.infer<typeof credentialsSchema>;

async function encryptionKey() {
  if (!/^[a-fA-F0-9]{64}$/.test(config.billing.credentialEncryptionKey)) {
    return await generateAPIError(
      errorMessage.invalid("Billing credential encryption key"),
      503,
    );
  }
  return Buffer.from(config.billing.credentialEncryptionKey, "hex");
}

export async function encryptBillingCredentials(
  credentials: Credentials,
  venueId: string,
): Promise<string> {
  const key = await encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(venueId, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(credentials), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export async function decryptBillingCredentials(
  ciphertext: string,
  venueId: string,
): Promise<Credentials> {
  const key = await encryptionKey();
  try {
    const bytes = Buffer.from(ciphertext, "base64");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      bytes.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(venueId, "utf8"));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const plain = Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]).toString("utf8");
    return credentialsSchema.parse(JSON.parse(plain));
  } catch {
    return await generateAPIError(
      errorMessage.invalid("Saved billing credentials"),
      503,
    );
  }
}
