import { Router } from "express";
import {
  completeLessonController,
  getCourseProgressController,
} from "./progress.controller.js";
import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

export const progressRouter = Router({ mergeParams: true });

// POST /api/v1/courses/:courseId/lessons/:lessonId/progress
progressRouter
  .route("/lessons/:lessonId/progress")
  .post(authenticate, authorizeRoles("student"), completeLessonController);

// GET /api/v1/courses/:courseId/progress/me
progressRouter
  .route("/progress/me")
  .get(authenticate, authorizeRoles("student"), getCourseProgressController);
