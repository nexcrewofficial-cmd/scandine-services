import { Request, Response } from 'express';
import { CheckoutService } from './checkout.service.js';
import { asyncHandler, responseUtils, successMessage } from '../../../shared/middlewares/index.js';

export class CheckoutController {
  static checkoutCash = asyncHandler(async (req: Request, res: Response) => {
    const venueId = req.venueId!;
    const customerUUID = req.customerUUID!;
    const { tableNumber } = req.body;

    const data = await CheckoutService.checkoutWithCash(venueId, customerUUID, tableNumber);
    return responseUtils.success(res, {
      data,
      message: successMessage.orderCreated,
      status: 201,
    });
  });
}

