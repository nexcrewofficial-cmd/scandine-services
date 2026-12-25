import { z } from "zod";

export const registerDeviceSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  countryCode: z.string().trim().max(16).optional(),
  phoneNumber: z.string().trim().max(40).optional(),
});
