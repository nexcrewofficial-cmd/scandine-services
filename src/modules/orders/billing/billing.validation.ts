import { z } from "zod";
import { errorMessage } from "../../../shared/constants/messages.constant.js";
import { createPinSchema } from "../../../shared/validation/pin.validation.js";

export const billingId = z
  .string()
  .regex(/^[a-fA-F0-9]{24}$/, errorMessage.invalid("Billing ID"));
export const billingConnectionBody = z
  .object({
    provider: z.literal("HMAC_BILLING").default("HMAC_BILLING"),
    enabled: z.boolean().default(true),
    restaurantId: billingId.optional(),
    apiKey: z.string().min(1).max(512),
    hmacSecret: z.string().min(1).max(512),
  })
  .strict();
const text = z.string().trim().min(1).max(500);
const booleanQuery = z.enum(["true", "false"]);
const paging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
export const billingIdParams = z.object({ id: billingId }).strict();
export const billingActiveQuery = z
  .object({ active: booleanQuery.optional() })
  .strict();
export const billingProductQuery = z
  .object({
    ...paging,
    category: text.optional(),
    search: text.optional(),
    availableOnly: booleanQuery.optional(),
  })
  .strict();
export const billingStatus = z.enum([
  "new",
  "cooking",
  "ready",
  "completed",
  "cancelled",
]);
export const billingOrderQuery = z
  .object({
    ...paging,
    status: z
      .enum([
        "all",
        "active",
        "new",
        "cooking",
        "ready",
        "completed",
        "cancelled",
      ])
      .optional(),
    tableNumber: text.optional(),
    waiterId: billingId.optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
    search: text.optional(),
  })
  .strict()
  .refine(
    (value) =>
      !value.startDate || !value.endDate || value.startDate <= value.endDate,
    {
      message: errorMessage.invalid("Date range"),
    },
  );
export const billingOption = z
  .object({
    optionId: z.string().regex(/^\d+$/),
    choiceId: z.string().regex(/^\d+$/),
    optionLabel: text,
    choiceLabel: text,
    priceModifier: z.number().finite(),
  })
  .strict();
export const billingItem = z
  .object({
    menuItemId: billingId,
    quantity: z.number().int().min(1).max(999),
    notes: z.string().max(1000).optional(),
    selectedOptions: z.array(billingOption).max(50).default([]),
  })
  .strict();
export const billingOrderBody = z
  .object({
    tableNumber: text,
    items: z.array(billingItem).min(1).max(100),
    description: z.string().max(1000).optional(),
    customerName: text.optional(),
    customerPhone: z.string().max(30).optional(),
  })
  .strict();
export const billingEditBody = z
  .object({ items: z.array(billingItem).min(1).max(100) })
  .strict();
export const billingTableBody = z
  .object({
    status: z.enum(["available", "occupied", "reserved"]),
    force: z.boolean().default(false),
    managerPin: createPinSchema("Manager PIN").optional(),
    confirmSettlement: z.boolean().optional(),
  })
  .strict();
export const billingManagedTableBody = z
  .object({
    tableNumber: z.string().trim().min(1).max(100),
    capacity: z.number().int().min(1).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();
export const billingManagedTableUpdateBody = billingManagedTableBody.partial();
export const billingStatusBody = z
  .object({
    status: billingStatus,
    managerPin: createPinSchema("Manager PIN").optional(),
    confirmSettlement: z.boolean().optional(),
  })
  .strict();

// External responses are allowlisted; unexpected provider fields never reach clients.
const timestamps = {
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
};
export const billingCategoryResponse = z.object({
  _id: billingId,
  name: z.string(),
  icon: z.string().optional(),
  isActive: z.boolean().optional(),
  order: z.number().optional(),
  restaurantId: billingId.optional(),
  ...timestamps,
});
export type BillingCategoryResponse = z.infer<typeof billingCategoryResponse>;
export const billingProductResponse = z.object({
  _id: billingId,
  name: z.string(),
  salePrice: z.number().finite(),
  gstRate: z.number().optional(),
  description: z.string().optional(),
  image: z.string().nullable().optional(),
  isAvailable: z.boolean(),
  isPopular: z.boolean().optional(),
  category: z.union([billingId, billingCategoryResponse]).nullable().optional(),
  options: z
    .array(
      z.object({
        label: z.string(),
        required: z.boolean().optional(),
        choices: z.array(
          z.object({ label: z.string(), priceModifier: z.number().finite() }),
        ),
      }),
    )
    .optional(),
});
export type BillingProductResponse = z.infer<typeof billingProductResponse>;
export const billingTableResponse = z.object({
  _id: billingId,
  tableNumber: z.string(),
  tableName: z.string().optional(),
  status: z.enum(["available", "occupied", "reserved"]),
  capacity: z.number().optional(),
  isActive: z.boolean().optional(),
  restaurantId: billingId.optional(),
  ...timestamps,
});
export type BillingTableResponse = z.infer<typeof billingTableResponse>;
export const billingOrderResponse = z.object({
  _id: billingId,
  tableNumber: z.string(),
  tableName: z.string().optional(),
  tableId: billingId.optional(),
  restaurantId: billingId.optional(),
  status: billingStatus,
  paymentStatus: z.string(),
  totalAmount: z.number().finite(),
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  description: z.string().optional(),
  waiterId: billingId.nullable().optional(),
  waiterName: z.string().optional(),
  items: z.array(
    z.object({
      _id: billingId.optional(),
      menuItemId: billingId,
      name: z.string(),
      image: z.string().nullable().optional(),
      quantity: z.number(),
      price: z.number().finite(),
      notes: z.string().optional(),
      selectedOptions: z.array(billingOption).optional(),
      description: z.string().optional(),
    }),
  ),
  ...timestamps,
});
export type BillingOrderResponse = z.infer<typeof billingOrderResponse>;
