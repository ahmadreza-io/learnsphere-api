import { Router } from "express";
import {
  createReviewController,
  getCourseReviewsController,
} from "./reviews.controller.js";
import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

export const reviewsRouter = Router({ mergeParams: true });

// Public endpoint: anyone can retrieve course reviews.
reviewsRouter.route("/").get(getCourseReviewsController);

// Only authenticated students can submit reviews.
reviewsRouter
  .route("/")
  .post(authenticate, authorizeRoles("student"), createReviewController);
