import type { RequestHandler } from "express";
import { enrollmentService } from "./enrollments.service.js";
import {
  courseIdParamsSchema,
  listMyEnrollmentsQuerySchema,
} from "./enrollments.schema.js";
import { UnAuthorizedError } from "@/shared/errors/app.error.js";

import type { ApiResponse } from "@/shared/types/api-response.js";

import type {
  Enrollment,
  ListMyEnrollmentsResult,
} from "./enrollments.types.js";

export const createEnrollmentController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);

  const enrollment = await enrollmentService.createEnrollment(
    courseId,
    req.auth.userId,
  );

  const response: ApiResponse<Enrollment> = {
    success: true,
    message: "Successfully enrolled in the course",
    data: enrollment,
  };

  return res.status(201).json(response);
};

export const getMyEnrollmentsController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  // Validate and normalize pagination query parameters.
  const query = listMyEnrollmentsQuerySchema.parse(req.query);

  // Retrieve enrollments belonging to the authenticated student.
  const result = await enrollmentService.getMyEnrollments(
    req.auth.userId,
    query,
  );

  const response: ApiResponse<ListMyEnrollmentsResult> = {
    success: true,
    message: "Enrollments retrieved successfully",
    data: result,
  };

  res.status(200).json(response);
};
