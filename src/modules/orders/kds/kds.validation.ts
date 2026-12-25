import { z } from 'zod';
import { OrderStatus, KdsItemStatus } from '@scan-and-dine/shared-types';

export const updateTicketStatusSchema = z.object({
  status: z.enum([OrderStatus.PREPARING, OrderStatus.READY]),
});

export const updateItemStatusSchema = z.object({
  kdsStatus: z.enum([KdsItemStatus.COOKING, KdsItemStatus.READY]),
});

export const printKOTSchema = z.object({
  stationTag: z.string().optional(),
});

export const toggleAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
});

