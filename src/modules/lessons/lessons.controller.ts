import type { RequestHandler } from "express";
import {
  ForbiddenError,
  UnAuthorizedError,
} from "@/shared/errors/app.error.js";

import type { ApiResponse } from "@/shared/types/api-response.js";
import {
  sectionIdParamsSchema,
  createLessonSchema,
  lessonIdParamsSchema,
  updateLessonsSchema,
} from "./lessons.schema.js";
import type { Lesson } from "./lessons.types.js";
import { lessonService } from "./lessons.service.js";

export const createLessonController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId, sectionId } = sectionIdParamsSchema.parse(req.params);

  const input = createLessonSchema.parse(req.body);

  const lesson = await lessonService.createLesson(
    courseId,
    sectionId,
    req.auth.userId,
    input,
  );

  const response: ApiResponse<Lesson> = {
    success: true,
    message: "Lesson created successfully",
    data: lesson,
  };

  return res.status(201).json(response);
};

export const updateLessonController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId, sectionId, lessonId } = lessonIdParamsSchema.parse(
    req.params,
  );
  const input = updateLessonsSchema.parse(req.body);

  const updatedLesson = await lessonService.updateLesson(
    courseId,
    sectionId,
    lessonId,
    req.auth.userId,
    input,
  );

  const response: ApiResponse<Lesson> = {
    success: true,
    message: "Lesson updated successfully",
    data: updatedLesson,
  };

  res.status(200).json(response);
};

export const deleteLessonController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId, sectionId, lessonId } = lessonIdParamsSchema.parse(
    req.params,
  );

  const deletedLesson = await lessonService.deleteLesson(
    courseId,
    sectionId,
    lessonId,
    req.auth.userId,
  );

  const response: ApiResponse<Lesson> = {
    success: true,
    message: "Lesson deleted successfully",
    data: deletedLesson,
  };

  return res.status(200).json(response);
};

export const getSectionLessonsController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId, sectionId } = sectionIdParamsSchema.parse(req.params);

  let lessons: Lesson[];

  if (req.auth.role === "student") {
    lessons = await lessonService.getSectionLessonsForStudent(
      courseId,
      sectionId,
      req.auth.userId,
    );
  } else if (req.auth.role === "instructor") {
    lessons = await lessonService.getSectionLessonInstructor(
      courseId,
      sectionId,
      req.auth.userId,
    );
  } else {
    throw new ForbiddenError("You are not allowed to access these lessons");
  }

  const response: ApiResponse<Lesson[]> = {
    success: true,
    message: "Lessons retrieved successfully",
    data: lessons,
  };

  res.status(200).json(response);
};
