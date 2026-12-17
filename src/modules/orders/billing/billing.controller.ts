import { asyncHandler as errorWrapper } from "../../../shared/middlewares/async-handler.js";
import { responseUtils } from "../../../shared/utils/response.util.js";
import { successMessage } from "../../../shared/constants/messages.constant.js";
import { BillingConnectionService } from "./billing-connection.service.js";
import { billingConnectionBody } from "./billing.validation.js";

export class BillingController {
  static connection = errorWrapper(async (req, res) =>
    responseUtils.success(res, {
      data: await BillingConnectionService.get(req.venueId!),
      message: successMessage.fetched("Billing connection"),
    }),
  );
  static saveConnection = errorWrapper(async (req, res) =>
    responseUtils.success(res, {
      data: await BillingConnectionService.save(
        req.venueId!,
        billingConnectionBody.parse(req.body),
      ),
      message: successMessage.updated("Billing connection"),
    }),
  );
  static disconnect = errorWrapper(async (req, res) =>
    responseUtils.success(res, {
      data: await BillingConnectionService.disconnect(req.venueId!),
      message: successMessage.deleted("Billing connection"),
    }),
  );
}
