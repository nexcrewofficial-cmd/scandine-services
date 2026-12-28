import { Request, Response, NextFunction } from "express";
import { IFeatureFlags, UserRole } from "@scan-and-dine/shared-types";
import { VenueModel } from "../../modules/menu/venues/venue.model.js";
import { AppError, errorMessage } from "../constants/messages.constant.js";

export const requireFeatureFlag = (flagName: keyof IFeatureFlags) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (req.user?.role === UserRole.SUPER_ADMIN) {
        return next();
      }

      const venueId = req.venueId;
      if (!venueId) {
        return next(AppError.badRequest(errorMessage.isRequired("Venue ID in request context")));
      }

      const venue = await VenueModel.findOne({
        _id: venueId,
        isDelete: { $ne: true },
        deletedAt: null,
      })
        .select("featureFlags")
        .lean();

      if (!venue || !venue.featureFlags || venue.featureFlags[flagName] !== true) {
        return next(AppError.forbidden(errorMessage.featureLocked(String(flagName))));
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};
