import { Request, Response, NextFunction } from "express";
import { AppError, errorMessage } from "../constants/messages.constant.js";
import { UserRole } from "@scan-and-dine/shared-types";
import jwt from "jsonwebtoken";
import type { JwtPayload } from "jsonwebtoken";
import { config } from "../../config/env.js";

export const requireVenueId = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  // Super Admin can bypass venueId scoping if querying global routes
  if (req.user?.role === UserRole.SUPER_ADMIN && !req.venueId) {
    return next();
  }

  // Extract from user token, query parameter, route param, or header
  const venueId =
    req.user?.venueId ||
    (req.params.venueId as string) ||
    (req.query.venueId as string) ||
    (req.headers["x-venue-id"] as string);

  if (!venueId) {
    return next(
      AppError.badRequest(errorMessage.isRequired("Venue ID in request context"))
    );
  }

  req.venueId = venueId;
  next();
};

export const requireCustomerDevice = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    return next(AppError.unauthorized(errorMessage.unauthorized));
  }
  try {
    const decoded = jwt.verify(authorization.slice(7), config.jwt.secret!) as JwtPayload;
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      !("tokenType" in decoded) ||
      decoded.tokenType !== "CUSTOMER_DEVICE" ||
      !("customerUUID" in decoded) ||
      typeof decoded.customerUUID !== "string"
    ) {
      return next(AppError.unauthorized(errorMessage.unauthorized));
    }
    req.customerUUID = decoded.customerUUID;
    req.customerSession = true;
    next();
  } catch {
    next(AppError.unauthorized(errorMessage.tokenExpired));
  }
};

// Only missing or empty placeholder credentials start a new guest session.
// Any actual credential must still be verified, including on guest order creation.
export const optionalCustomerDevice = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const authorization = req.headers.authorization?.trim();
  if (authorization === undefined || /^(?:(?:Bearer\s+)?(?:undefined|null)|Bearer)?$/i.test(authorization)) {
    return next();
  }
  requireCustomerDevice(req, res, next);
};
