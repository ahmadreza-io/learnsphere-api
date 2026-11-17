import type { RequestHandler } from "express";
import { reviewsService } from "./reviews.service.js";
import type { ApiResponse } from "@/shared/types/api-response.js";
import { UnAuthorizedError } from "@/shared/errors/app.error.js";
import {
  createReviewSchema,
  courseIdParamsSchema,
  listCourseReviewsQuerySchema,
} from "./reviews.schema.js";

import type { Review, ListCourseReviewsResult } from "./reviews.types.js";

export const createReviewController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);

  const input = createReviewSchema.parse(req.body);

  const review = await reviewsService.createReview(
    courseId,
    req.auth.userId,
    input,
  );

  const response: ApiResponse<Review> = {
    success: true,
    message: "Review submitted successfully",
    data: review,
  };

  return res.status(201).json(response);
};

export const getCourseReviewsController: RequestHandler = async (req, res) => {
  const { courseId } = courseIdParamsSchema.parse(req.params);
  const query = listCourseReviewsQuerySchema.parse(req.query);

  const result = await reviewsService.getCourseReviews(courseId, query);

  const response: ApiResponse<ListCourseReviewsResult> = {
    success: true,
    message: "Course reviews retrieved successfully",
    data: result,
  };

  return res.status(200).json(response);
};
