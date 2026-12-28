import { Request, Response, NextFunction } from "express";
import { SubscriptionStatus, UserRole } from "@scan-and-dine/shared-types";
import { VenueModel } from "../../modules/menu/venues/venue.model.js";
import { AppError, errorMessage } from "../constants/messages.constant.js";

export const requireActiveSubscription = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Super Admins bypass subscription checks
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
      .select("subscriptionStatus isActive")
      .lean();

    if (!venue || !venue.isActive) {
      return next(AppError.forbidden(errorMessage.forbidden));
    }

    if (venue.subscriptionStatus === SubscriptionStatus.PAST_DUE) {
      return next(AppError.paymentRequired(errorMessage.subscriptionPastDue));
    }

    if (venue.subscriptionStatus === SubscriptionStatus.CANCELLED) {
      return next(AppError.paymentRequired(errorMessage.subscriptionCancelled));
    }

    next();
  } catch (error) {
    next(error);
  }
};
