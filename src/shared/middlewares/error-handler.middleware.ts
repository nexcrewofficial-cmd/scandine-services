import { Request, Response, NextFunction } from "express";
import { APIError } from "./app-error.js";
import { AppError, errorMessage } from "../constants/messages.constant.js";
import { logger } from "@scan-and-dine/logger";
import { ZodError } from "zod";
import { responseUtils } from "../utils/response.util.js";

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Handle Zod Validation Errors
  if (err instanceof ZodError) {
    responseUtils.error(res, {
      status: 400,
      message: errorMessage.validationFailed,
      data: {
        details: err.issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  // Handle Known APIError & AppError
  if (err instanceof APIError || err instanceof AppError) {
    const apiErr = err as APIError;
    const statusCode = apiErr.statusCode || 500;

    if (statusCode >= 500) {
      logger.error({ err }, `Server Error [${statusCode}]: ${apiErr.message}`);
    } else {
      logger.warn(`Client Error [${statusCode}]: ${apiErr.message}`);
    }

    responseUtils.error(res, {
      status: statusCode,
      message: apiErr.message,
      data: apiErr.data,
    });
    return;
  }

  // Handle Unexpected Errors
  logger.error({ err }, "Unhandled Unexpected Exception");
  responseUtils.error(res, {
    status: 500,
    message: errorMessage.internalServerError,
  });
};
