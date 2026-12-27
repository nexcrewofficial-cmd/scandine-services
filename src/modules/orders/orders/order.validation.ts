import { z } from 'zod';
import { errorMessage } from '../../../shared/constants/messages.constant.js';

export const orderIdempotencyKeySchema = z.string({ required_error: errorMessage.orderIdempotencyKeyInvalid }).regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  errorMessage.orderIdempotencyKeyInvalid,
);

export const orderSelectionSchema = z.object({
  menuItemId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().int().min(1).max(100),
  modifiersSelected: z.array(z.object({
    groupName: z.string().min(1).max(100),
    optionName: z.string().min(1).max(100),
    extraPrice: z.number().finite().optional(),
  })).max(100).default([]),
  specialInstructions: z.string().max(1000).optional(),
}).passthrough();

export const createOrderSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  countryCode: z.string().trim().min(1).max(16).optional(),
  phoneNumber: z.string().trim().min(1).max(40).optional(),
  tableNumber: z.string().trim().min(1).max(100).optional(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).optional(),
  paymentMethod: z.enum(['CASH', 'CARD', 'ONLINE', 'UPI']).optional(),
  notes: z.string().max(1000).optional(),
  items: z.array(orderSelectionSchema).min(1).max(100),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PREPARING', 'READY', 'SERVED']),
  version: z.number().int().min(0),
});
