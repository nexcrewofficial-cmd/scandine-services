import { Router } from 'express';
import { CustomerController } from './customer.controller.js';
import { requireCustomerDevice } from "../../../shared/middlewares/tenancy.middleware.js";

const router = Router();

router.post('/device', CustomerController.registerDevice);
router.get('/favorites', requireCustomerDevice, CustomerController.getFavorites);

export const customerAuthRouter = router;
