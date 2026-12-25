import { Router } from 'express';
import { OrderController } from './order.controller.js';
import { authenticateJwt, requireVenueId, requireRole, requireCustomerDevice } from '@scan-and-dine/shared-middlewares';
import { UserRole } from '@scan-and-dine/shared-types';
import { validateRequest } from '../../../shared/middlewares/validate.middleware.js';
import { z } from 'zod';
import { orderSelectionSchema } from './order-pricing.service.js';

const router = Router();

// Call Waiter button from Customer App
router.post('/call-waiter', requireVenueId, OrderController.callWaiter);

// Customer or Waiter creating order
router.post('/', requireVenueId, requireCustomerDevice, validateRequest({ body: z.object({
  tableNumber: z.string().trim().min(1).max(100).optional(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).optional(),
  paymentMethod: z.enum(['CASH', 'CARD', 'ONLINE', 'UPI']).optional(),
  notes: z.string().max(1000).optional(),
  items: z.array(orderSelectionSchema).min(1).max(100),
}) }), OrderController.createOrder);
router.get('/:id', requireVenueId, requireCustomerDevice, OrderController.getOrder);

// Protected Staff routes
router.use(authenticateJwt);
router.use(requireVenueId);

router.get('/', OrderController.listOrders);
router.patch(
  '/:id/status',
  requireRole(UserRole.VENUE_ADMIN, UserRole.MANAGER, UserRole.WAITER, UserRole.KITCHEN_STAFF),
  validateRequest({ body: z.object({
    status: z.enum(['PREPARING', 'READY', 'SERVED']),
    version: z.number().int().min(0),
  }) }),
  OrderController.updateStatus
);

export const orderRouter = router;
