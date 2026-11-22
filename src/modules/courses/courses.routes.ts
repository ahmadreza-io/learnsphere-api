import { Router } from "express";
import {
  createCourseController,
  getCourseController,
  getCourseByIdController,
  updateCourseController,
  archiveCourseController,
  publishCourseController,
} from "./courses.controller.js";
import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";
import { sectionRouter } from "../sections/sections.routes.js";
import { courseEnrollmentRouter } from "../enrollments/enrollments.route.js";
import { progressRouter } from "../progress/progress.routes.js";
import { reviewsRouter } from "../reviews/reviews.routes.js";

export const courseRouter = Router();

courseRouter.route("/").get(getCourseController);

courseRouter
  .route("/")
  .post(authenticate, authorizeRoles("instructor"), createCourseController);

courseRouter.route("/:courseId").get(getCourseByIdController);

courseRouter
  .route("/:courseId")
  .patch(authenticate, authorizeRoles("instructor"), updateCourseController);

courseRouter
  .route("/:courseId/archive")
  .patch(authenticate, authorizeRoles("instructor"), archiveCourseController);

courseRouter
  .route("/:courseId/publish")
  .patch(authenticate, authorizeRoles("instructor"), publishCourseController);

// Nested section routes
courseRouter.use("/:courseId", progressRouter);
courseRouter.use("/:courseId/sections", sectionRouter);
courseRouter.use("/:courseId/enrollments", courseEnrollmentRouter);
courseRouter.use("/:courseId/reviews", reviewsRouter);
