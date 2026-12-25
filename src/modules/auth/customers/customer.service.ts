import { CustomerModel } from './customer.model.js';
import { ListResult } from "@scan-and-dine/shared-types";
import { randomUUID } from "node:crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { config } from "../../../config/env.js";
import { AppError } from "../../../shared/constants/messages.constant.js";

export class CustomerService {
  static async registerOrGetDevice(phoneNumber?: string) {
    if (phoneNumber !== undefined && !/^[6-9][0-9]{9}$/.test(phoneNumber)) {
      throw AppError.badRequest("Please enter a valid 10-digit mobile number.");
    }
    const deviceUUID = randomUUID();
    const customer = await CustomerModel.create({ deviceUUID, phoneNumber });
    const sessionToken = jwt.sign(
      { customerUUID: deviceUUID, tokenType: "CUSTOMER_DEVICE" },
      config.jwt.secret!,
      { expiresIn: config.jwt.expiresIn as SignOptions["expiresIn"] },
    );
    return {
      deviceUUID,
      sessionToken,
      name: customer.name,
      preferredLanguage: customer.preferredLanguage,
      marketingOptIn: customer.marketingOptIn,
    };
  }

  static async getFavorites(deviceUUID: string): Promise<ListResult<"favorites", string>> {
    const customer = await CustomerModel.findOne({ deviceUUID });
    const favorites = customer?.favoriteItemIds || [];
    return { favorites, totalCount: favorites.length };
  }
}
