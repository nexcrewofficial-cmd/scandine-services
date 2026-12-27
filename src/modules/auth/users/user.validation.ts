import { z } from "zod";
import { EmploymentType, Gender } from "@scan-and-dine/shared-types";
import { errorMessage } from "../../../shared/constants/messages.constant.js";
import { createPinSchema } from "../../../shared/validation/pin.validation.js";

import { assignableStaffRoles } from "./user.authorization.js";

const omitEmptyOptionalValue = (value: unknown): unknown =>
  value === null || (typeof value === "string" && value.trim() === "") ? undefined : value;

export const createStaffSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Invalid email address"),
  phoneNumber: z.string().optional(),
  gender: z.preprocess(omitEmptyOptionalValue, z.nativeEnum(Gender).optional()),
  password: z.string().min(6).optional(),
  pinCode: createPinSchema(),
  role: z.enum(assignableStaffRoles, {
    errorMap: () => ({ message: errorMessage.invalidEnum("role") }),
  }),
  employeeId: z.string().optional(),
  hourlyRate: z.preprocess(omitEmptyOptionalValue, z.number().min(0).optional()),
  employmentType: z.preprocess(omitEmptyOptionalValue, z.nativeEnum(EmploymentType).optional()),
});

export const updateStaffSchema = createStaffSchema.pick({
  firstName: true,
  lastName: true,
  email: true,
  phoneNumber: true,
  gender: true,
  role: true,
  employmentType: true,
  hourlyRate: true,
}).extend({
  customPermissions: z.array(z.string()),
  password: z.preprocess(omitEmptyOptionalValue, z.string().min(6).optional()),
  pinCode: z.preprocess(omitEmptyOptionalValue, createPinSchema().optional()),
  language: z.string().min(1, errorMessage.isRequired("Language")),
  theme: z.enum(["LIGHT", "DARK", "SYSTEM"], {
    errorMap: () => ({ message: errorMessage.invalidEnum("theme") }),
  }),
}).partial().strict();
