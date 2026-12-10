import { Router } from "express";
import { UserController } from "./user.controller.js";
import {
  authenticateJwt,
  requireRole,
  requireVenueId,
  validateRequest,
} from "@scan-and-dine/shared-middlewares";
import { UserRole } from "@scan-and-dine/shared-types";
import { createStaffSchema, updateStaffSchema } from "./user.validation.js";
import { idParamsSchema } from "../../../shared/validation/menu.validation.js";

const router = Router();

router.use(authenticateJwt);
router.use(requireVenueId);
router.use(requireRole(UserRole.VENUE_ADMIN, UserRole.MANAGER));

router.get("/", UserController.listStaff);
router.get("/:id", validateRequest({ params: idParamsSchema }), UserController.getStaff);
router.post("/", validateRequest({ body: createStaffSchema }), UserController.createStaff);
router.put("/:id", validateRequest({ params: idParamsSchema, body: updateStaffSchema }), UserController.updateStaff);
router.delete("/:id", validateRequest({ params: idParamsSchema }), UserController.deleteStaff);

export const userStaffRouter = router;
