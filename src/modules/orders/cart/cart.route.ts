import { Router } from 'express';
import { CartController } from './cart.controller.js';
import { requireVenueId, requireFeatureFlag, requireCustomerDevice } from '@scan-and-dine/shared-middlewares';
import { validateRequest } from '../../../shared/middlewares/validate.middleware.js';
import { z } from 'zod';
import { orderSelectionSchema } from '../orders/order.validation.js';

const router = Router();

router.use(requireVenueId);
router.use(requireFeatureFlag('hasScanToOrder'));
router.use(requireCustomerDevice);

router.get('/', CartController.getCart);
router.post('/items', validateRequest({ body: z.object({
  tableNumber: z.string().trim().min(1).max(100).optional(),
  item: orderSelectionSchema,
}) }), CartController.addItem);
router.delete('/clear', CartController.clearCart);

export const cartRouter = router;
