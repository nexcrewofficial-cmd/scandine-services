import { CustomerModel, ICustomerDocument } from './customer.model.js';
import { DeviceAuthDTO, ListResult } from "@scan-and-dine/shared-types";

export class CustomerService {
  static async registerOrGetDevice(dto: DeviceAuthDTO): Promise<ICustomerDocument> {
    let customer = await CustomerModel.findOne({ deviceUUID: dto.deviceUUID });

    if (!customer) {
      customer = await CustomerModel.create({
        deviceUUID: dto.deviceUUID,
        phoneNumber: dto.phoneNumber,
      });
    } else if (dto.phoneNumber && !customer.phoneNumber) {
      // Identity linking: OTP phone number binding
      customer.phoneNumber = dto.phoneNumber;
      await customer.save();
    }

    return customer;
  }

  static async getFavorites(deviceUUID: string): Promise<ListResult<"favorites", string>> {
    const customer = await CustomerModel.findOne({ deviceUUID });
    const favorites = customer?.favoriteItemIds || [];
    return { favorites, totalCount: favorites.length };
  }
}
