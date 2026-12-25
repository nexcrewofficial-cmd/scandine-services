import { Request, Response } from 'express';
import { CheckoutService } from './checkout.service.js';
import { asyncHandler, responseUtils, successMessage } from '../../../shared/middlewares/index.js';
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";

export class CheckoutController {
  static checkoutCash = asyncHandler(async (req: Request, res: Response) => {
    const venueId = req.venueId!;
    const customerUUID = req.customerUUID!;
    if (!customerUUID) throw AppError.unauthorized("Please sign in with your mobile number to complete checkout.");
    const { tableNumber } = req.body;

    const data = await CheckoutService.checkoutWithCash(venueId, customerUUID, tableNumber);
    return responseUtils.success(res, {
      data,
      message: successMessage.orderCreated,
      status: 201,
    });
  });
}

