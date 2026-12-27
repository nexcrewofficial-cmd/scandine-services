import { Router } from "express";
import { VenueController } from "./venue.controller.js";
import { authenticateJwt, requireVenueId, requireRole, validateRequest } from "@scan-and-dine/shared-middlewares";
import { UserRole } from "@scan-and-dine/shared-types";
import { publicVenueParamsSchema } from "./venue.validation.js";

const router = Router();

// Public route for customer web (supports both /:venueSlug and /public/:venueSlug)
router.get("/:venueSlug", validateRequest({ params: publicVenueParamsSchema }), VenueController.getPublicVenue);
router.get("/public/:venueSlug", validateRequest({ params: publicVenueParamsSchema }), VenueController.getPublicVenue);

// Waiters and kitchen staff may read venue settings; updates stay admin/manager-only.
router.use(authenticateJwt);
router.use(requireVenueId);

router.get(
  "/",
  requireRole(UserRole.VENUE_ADMIN, UserRole.MANAGER, UserRole.WAITER, UserRole.KITCHEN_STAFF),
  VenueController.getSettings,
);
router.use(requireRole(UserRole.VENUE_ADMIN, UserRole.MANAGER));
router.put("/", VenueController.updateSettings);
router.patch("/", VenueController.updateSettings);

export const venueRouter = router;
