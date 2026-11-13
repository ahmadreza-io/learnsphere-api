import { Router } from "express";
import {
  createLessonController,
  updateLessonController,
  deleteLessonController,
  getSectionLessonsController,
} from "./lessons.controller.js";

import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

export const lessonRouter = Router({ mergeParams: true });

lessonRouter
  .route("/")
  .get(
    authenticate,
    authorizeRoles("student", "instructor"),
    getSectionLessonsController,
  );

lessonRouter
  .route("/")
  .post(authenticate, authorizeRoles("instructor"), createLessonController);

lessonRouter
  .route("/:lessonId")
  .patch(authenticate, authorizeRoles("instructor"), updateLessonController);

lessonRouter
  .route("/:lessonId")
  .delete(authenticate, authorizeRoles("instructor"), deleteLessonController);
