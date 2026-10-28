import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

import { AppError } from "../errors/app.error.js";

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // preventing Express API from trying to send a second response to the same request.
  if (res.headersSent) {
    return next(err);
  }

  // Handle Zod validation failures as client errors.
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Request validation failed",
      errors: err.issues.map((issue) => ({
        field: issue.path.map(String).join("."),
        message: issue.message,
      })),
    });
  }

  // Handle recognized application errors.
  if (err instanceof AppError && err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  // Log unexpected errors on the server only.
  console.error("Unhandled request error:", {
    method: req.method,
    url: req.originalUrl,
    error: err,
  });

  return res.status(500).json({
    success: false,
    message: "Internal Server Error",
  });
};
