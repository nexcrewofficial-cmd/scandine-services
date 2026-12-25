import { VenueModel, IVenueDocument } from "./venue.model.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";
import { IVenue } from "@scan-and-dine/shared-types";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";

export class VenueService {
  static async getVenueBySlug(slug: string): Promise<IVenueDocument> {
    const venue = await VenueModel.findOne({ slug: slug.trim().toLowerCase(), isDelete: false });
    if (!venue) {
      throw AppError.notFound(errorMessage.notFound("Venue"));
    }
    if (!venue.isActive) {
      throw AppError.forbidden(errorMessage.inactive("Venue"));
    }
    return venue;
  }

  static async getVenueById(venueId: string): Promise<IVenueDocument> {
    const venue = await VenueModel.findById(venueId);
    if (!venue) {
      throw AppError.notFound(errorMessage.notFound("Venue"));
    }
    return venue;
  }

  static async updateSettings(
    venueId: string,
    updates: Partial<IVenue>
  ): Promise<IVenueDocument> {
    // Plans and entitlements belong to platform subscription management, not venue settings.
    if (Object.keys(updates).some((key) => key.startsWith("$") || key.includes(".") ||
      ["subscriptionTier", "subscriptionStatus", "featureFlags"].includes(key))) {
      return await generateAPIError(errorMessage.forbidden, 403);
    }
    const venue = await VenueModel.findByIdAndUpdate(venueId, updates, { new: true });
    if (!venue) {
      throw AppError.notFound(errorMessage.notFound("Venue"));
    }
    return venue;
  }
}
