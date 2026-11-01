import { Router } from "express";
import {
  createCourseController,
  getCourseController,
  getCourseByIdController,
} from "./courses.controller.js";
import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

export const courseRouter = Router();

courseRouter.route("/").get(getCourseController);

courseRouter
  .route("/")
  .post(authenticate, authorizeRoles("instructor"), createCourseController);

courseRouter.route("/:courseId").get(getCourseByIdController);
