import { z } from "zod";
import { createPinSchema } from "../../../shared/validation/pin.validation.js";

export const adminLoginSchema = z.object({
  email: z.string().email("Valid email address required"),
  password: z.string().min(1, "Password is required"),
});

export const staffPinLoginSchema = z.object({
  venueId: z.string().min(1, "Venue ID is required"),
  pinCode: createPinSchema(),
  employeeId: z.string().optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, "Refresh token is required"),
});
