import { VenueModel, IVenueDocument } from "./venue.model.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";
import { IVenue } from "@scan-and-dine/shared-types";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";
import { objectIdSchema } from "../../../shared/validation/menu.validation.js";
import { publicVenueIdentifierSchema } from "./venue.validation.js";

export class VenueService {
  static async getPublicVenue(identifier: string): Promise<IVenueDocument> {
    const normalizedIdentifier = publicVenueIdentifierSchema.parse(identifier).toLowerCase();
    // Public venue discovery resolves tenant context; existing slugs take precedence over IDs.
    // Super-admin creates venues with deletedAt but without the legacy isDelete flag.
    const notDeleted = { $or: [{ isDelete: false }, { isDelete: { $exists: false } }] };
    let venue = await VenueModel.findOne({ slug: normalizedIdentifier, ...notDeleted });
    if (!venue && objectIdSchema.safeParse(normalizedIdentifier).success) {
      venue = await VenueModel.findOne({
        _id: normalizedIdentifier,
        ...notDeleted,
      });
    }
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
    const venue = await VenueModel.findOneAndUpdate({ _id: venueId, isDelete: false }, { $set: updates }, { new: true, runValidators: true });
    if (!venue) {
      throw AppError.notFound(errorMessage.notFound("Venue"));
    }
    return venue;
  }
}
