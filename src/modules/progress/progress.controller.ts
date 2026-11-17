import type { RequestHandler } from "express";
import { progressService } from "./progress.service.js";
import {
  courseIdParamsSchema,
  courseLessonParamsSchema,
} from "./progress.schema.js";
import { UnAuthorizedError } from "@/shared/errors/app.error.js";
import type { LessonProgress, CourseProgressResult } from "./progress.types.js";
import type { ApiResponse } from "@/shared/types/api-response.js";

export const completeLessonController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId, lessonId } = courseLessonParamsSchema.parse(req.params);

  const progress = await progressService.completeLesson(
    courseId,
    lessonId,
    req.auth.userId,
  );

  const response: ApiResponse<LessonProgress> = {
    success: true,
    message: "Lesson marked as completed successfully",
    data: progress,
  };

  return res.status(200).json(response);
};

export const getCourseProgressController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);

  const progress = await progressService.getCourseProgress(
    courseId,
    req.auth.userId,
  );

  const response: ApiResponse<CourseProgressResult> = {
    success: true,
    message: "Course progress retrieved successfully",
    data: progress,
  };

  return res.status(200).json(response);
};
