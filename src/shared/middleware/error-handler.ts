import type { ErrorRequestHandler } from "express";
import { pino } from "pino";

const logger = pino();

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  logger.error({ err }, "Unhandled request error");

  if (res.headersSent) {
    return next(err);
  }

  return res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
    },
  });
};
