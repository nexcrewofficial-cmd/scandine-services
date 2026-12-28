import { Router } from "express";
import { authenticateJwt } from "../../../shared/middlewares/auth.middleware.js";
import { requireRole } from "../../../shared/middlewares/rbac.middleware.js";
import { requireVenueId } from "../../../shared/middlewares/tenancy.middleware.js";
import { requireFeatureFlag } from "../../../shared/middlewares/feature-flag.middleware.js";
import { asyncHandler as errorWrapper } from "../../../shared/middlewares/async-handler.js";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";
import { errorMessage } from "../../../shared/constants/messages.constant.js";
import { UserRole } from "../../auth/users/user.enum.js";
import { BillingController } from "./billing.controller.js";

const router = Router();
router.use(authenticateJwt, requireVenueId);
router.use(
  errorWrapper(async (req, _res, next) => {
    // A header/query parameter must never grant a token access to another venue.
    if (!req.user?.venueId || req.user.venueId !== req.venueId) {
      return await generateAPIError(errorMessage.forbidden, 403);
    }
    next();
  }),
);
const owner = requireRole(UserRole.VENUE_ADMIN);
router.get("/connection", owner, BillingController.connection);
router.put("/connection", owner, requireFeatureFlag("hasPOSIntegration"), BillingController.saveConnection);
router.delete("/connection", owner, BillingController.disconnect);

export const billingRouter = router;
