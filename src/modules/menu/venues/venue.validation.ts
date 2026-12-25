import { z } from "zod";
import { errorMessage } from "../../../shared/constants/messages.constant.js";

export const publicVenueIdentifierSchema = z.string().trim()
  .min(1, errorMessage.isRequired("Venue slug or ID"));

export const publicVenueParamsSchema = z.object({
  venueSlug: publicVenueIdentifierSchema,
});
