import { Router } from 'express';
import { OrderController } from './order.controller.js';
import { authenticateJwt, requireVenueId, requireFeatureFlag, requireRole, requireCustomerDevice, optionalCustomerDevice } from '@scan-and-dine/shared-middlewares';
import { UserRole } from '@scan-and-dine/shared-types';
import { validateBody } from '../../../shared/middlewares/validate.middleware.js';
import { createOrderSchema, updateOrderStatusSchema } from './order.validation.js';
import { limitGuestOrders } from './guest-order-limit.js';

const router = Router();

// Call Waiter button from Customer App
router.post('/call-waiter', requireVenueId, requireFeatureFlag('hasCallWaiter'), OrderController.callWaiter);

// Customer creating/viewing orders
router.post('/', requireVenueId, requireFeatureFlag('hasScanToOrder'), optionalCustomerDevice, limitGuestOrders, validateBody(createOrderSchema), OrderController.createOrder);
router.get('/history', requireVenueId, requireFeatureFlag('hasScanToOrder'), requireCustomerDevice, OrderController.getCustomerHistory);
router.get('/:id', requireVenueId, requireFeatureFlag('hasScanToOrder'), requireCustomerDevice, OrderController.getOrder);

// Protected Staff routes
router.use(authenticateJwt);
router.use(requireVenueId);

router.get('/', OrderController.listOrders);
router.patch(
  '/:id/status',
  requireRole(UserRole.VENUE_ADMIN, UserRole.MANAGER, UserRole.WAITER, UserRole.KITCHEN_STAFF),
  validateBody(updateOrderStatusSchema),
  OrderController.updateStatus
);

export const orderRouter = router;
