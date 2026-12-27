import { CustomerModel } from './customer.model.js';
import { ListResult } from "@scan-and-dine/shared-types";
import { randomUUID } from "node:crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { config } from "../../../config/env.js";
import { registerDeviceSchema } from "./customer.validation.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";

export class CustomerService {
  private static signCustomerSession(deviceUUID: string): string {
    return jwt.sign(
      { customerUUID: deviceUUID, tokenType: "CUSTOMER_DEVICE" },
      config.jwt.secret!,
      { expiresIn: config.jwt.customerExpiresIn as SignOptions["expiresIn"] },
    );
  }

  static async reissueCustomerSession(deviceUUID: string, expiresAt: number): Promise<string> {
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) {
      throw AppError.unauthorized(errorMessage.sessionExpired);
    }
    const customer = await CustomerModel.findOne({ deviceUUID, deletedAt: null, isBanned: { $ne: true } }).select("_id");
    if (!customer) throw AppError.unauthorized(errorMessage.unauthorized);
    return jwt.sign({ customerUUID: deviceUUID, tokenType: "CUSTOMER_DEVICE", exp: expiresAt }, config.jwt.secret!);
  }

  static async registerOrGetDevice(phoneNumber?: string, countryCode?: string, name?: string) {
    const contact = registerDeviceSchema.parse({ phoneNumber, countryCode, name });
    const deviceUUID = randomUUID();
    const customer = await CustomerModel.create({ deviceUUID, ...contact });
    const sessionToken = this.signCustomerSession(deviceUUID);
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
