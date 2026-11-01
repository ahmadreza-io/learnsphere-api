import { Router } from "express";
import { createCourseController } from "./courses.controller.js";
import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

export const courseRouter = Router();

courseRouter
  .route("/")
  .post(authenticate, authorizeRoles("instructor"), createCourseController);
