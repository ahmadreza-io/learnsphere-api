import { Router } from "express";
import {
  createSectionController,
  getCourseSectionsController,
  updateSectionController,
  deleteSectionController,
  reorderSectionsController,
} from "./sections.controller.js";
import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

import { lessonRouter } from "../lessons/lessons.route.js";

export const sectionRouter = Router({ mergeParams: true });

sectionRouter
  .route("/")
  .post(authenticate, authorizeRoles("instructor"), createSectionController);

sectionRouter.route("/").get(getCourseSectionsController);

sectionRouter
  .route("/reorder")
  .patch(authenticate, authorizeRoles("instructor"), reorderSectionsController);

sectionRouter
  .route("/:sectionId")
  .patch(authenticate, authorizeRoles("instructor"), updateSectionController);

sectionRouter
  .route(":/sectionId")
  .delete(authenticate, authorizeRoles("instructor"), deleteSectionController);

sectionRouter.use("/:sectionId/lessons", lessonRouter);
