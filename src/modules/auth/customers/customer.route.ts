import { Router } from 'express';
import { CustomerController } from './customer.controller.js';
import { requireCustomerDevice } from "../../../shared/middlewares/tenancy.middleware.js";
import { validateBody } from "../../../shared/middlewares/validate.middleware.js";
import { registerDeviceSchema } from './customer.validation.js';

const router = Router();

router.post('/device', validateBody(registerDeviceSchema), CustomerController.registerDevice);
// Temporarily disabled (wishlist/favorites removed for now — kept for future use).
// router.get('/favorites', requireCustomerDevice, CustomerController.getFavorites);

export const customerAuthRouter = router;
