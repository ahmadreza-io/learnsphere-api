import { Router } from "express";
import {
  createEnrollmentController,
  getMyEnrollmentsController,
} from "./enrollments.controller.js";

import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

// Handles endpoints nested under a course.
// mergeParams preserves courseId from the parent router.

export const courseEnrollmentRouter = Router({ mergeParams: true });

export const enrollmentRouter = Router();

courseEnrollmentRouter
  .route("/")
  .post(authenticate, authorizeRoles("student"), createEnrollmentController);

enrollmentRouter
  .route("/me")
  .get(authenticate, authorizeRoles("student"), getMyEnrollmentsController);
