import { z } from "zod";
import { errorMessage } from "../constants/messages.constant.js";

export const createPinSchema = (field: string = "PIN") => {
  const message = errorMessage.exactDigits(field, 6);
  return z.string({ required_error: message, invalid_type_error: message })
    .regex(/^[0-9]{6}$/, message);
};
