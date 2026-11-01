import type { RequestHandler } from "express";
import { courseService } from "./courses.service.js";
import { createCourseSchema } from "./courses.schema.js";
import type { Course } from "./courses.types.js";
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
