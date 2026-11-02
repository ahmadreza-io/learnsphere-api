import type { RequestHandler } from "express";
import { courseService } from "./courses.service.js";
import {
  createCourseSchema,
  courseIdParamsSchema,
  listCoursesQuerySchema,
  updateCourseSchema,
} from "./courses.schema.js";
import type { Course, listCoursesResult } from "./courses.types.js";
import type { ApiResponse } from "@/shared/types/api-response.js";
import { UnAuthorizedError } from "@/shared/errors/app.error.js";

export const createCourseController: RequestHandler = async (req, res) => {
  // 1. Ensure the authenticated user exists in the request context.
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  // 2. Validate the incoming request body.
  const input = createCourseSchema.parse(req.body);

  // 3. Get the instructor ID from the authentication context.

  const instructorId = req.auth.userId;

  // 4. Call the business logic.
  const course = await courseService.createCourse(instructorId, input);

  // 5. Build a consistent API response.
  const response: ApiResponse<Course> = {
    success: true,
    message: "Course created successfully",
    data: course,
  };

  return res.status(201).json(response);
};

export const getCourseController: RequestHandler = async (req, res) => {
  // 1. Validate query parameters.
  const query = listCoursesQuerySchema.parse(req.query);

  // 2. Retrieve published courses.
  const result = await courseService.getPublishedCourses(query);

  // 3. Build API response.
  const response: ApiResponse<listCoursesResult> = {
    success: true,
    message: "Courses retrieved successfully",
    data: result,
  };

  return res.status(200).json(response);
};

export const getCourseByIdController: RequestHandler = async (req, res) => {
  const { courseId } = courseIdParamsSchema.parse(req.params);

  const course = await courseService.getPublishedCourseById(courseId);

  const response: ApiResponse<Course> = {
    success: true,
    message: "Course retrieved successfully",
    data: course,
  };

  return res.status(200).json(response);
};

export const updateCourseController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);
  const input = updateCourseSchema.parse(req.body);

  const updatedCourse = await courseService.updateCourse(
    courseId,
    req.auth.userId,
    input,
  );

  const response: ApiResponse<Course> = {
    success: true,
    message: "Course updated successfully",
    data: updatedCourse,
  };

  return res.status(200).json(response);
};

export const archiveCourseController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);

  const archivedCourse = await courseService.archiveCourse(
    courseId,
    req.auth.userId,
  );

  const response: ApiResponse<Course> = {
    success: true,
    message: "Course archived successfully",
    data: archivedCourse,
  };

  return res.status(200).json(response);
};

export const publishCourseController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);

  const publishedCourse = await courseService.publishCourse(
    courseId,
    req.auth.userId,
  );

  const response: ApiResponse<Course> = {
    success: true,
    message: "Course published successfully",
    data: publishedCourse,
  };

  res.status(200).json(response);
};
