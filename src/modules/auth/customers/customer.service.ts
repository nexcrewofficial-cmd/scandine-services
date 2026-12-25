import { CustomerModel } from './customer.model.js';
import { ListResult } from "@scan-and-dine/shared-types";
import { randomUUID } from "node:crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { config } from "../../../config/env.js";
import { registerDeviceSchema } from "./customer.validation.js";

export class CustomerService {
  static async registerOrGetDevice(phoneNumber?: string, countryCode?: string, name?: string) {
    const contact = registerDeviceSchema.parse({ phoneNumber, countryCode, name });
    const deviceUUID = randomUUID();
    const customer = await CustomerModel.create({ deviceUUID, ...contact });
    const sessionToken = jwt.sign(
      { customerUUID: deviceUUID, tokenType: "CUSTOMER_DEVICE" },
      config.jwt.secret!,
      { expiresIn: config.jwt.customerExpiresIn as SignOptions["expiresIn"] },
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
