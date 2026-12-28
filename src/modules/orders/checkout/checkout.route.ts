import { Router } from "express";
import { CheckoutController } from "./checkout.controller.js";
import { requireVenueId, requireFeatureFlag, requireCustomerDevice } from "@scan-and-dine/shared-middlewares";

const router = Router();

router.use(requireVenueId);
router.use(requireFeatureFlag("hasScanToOrder"));
router.use(requireCustomerDevice);

router.post("/cash", CheckoutController.checkoutCash);

export const checkoutRouter = router;
