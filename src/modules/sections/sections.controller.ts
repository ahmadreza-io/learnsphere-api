import type { RequestHandler } from "express";
import { UnAuthorizedError } from "@/shared/errors/app.error.js";
import { sectionService } from "./sections.service.js";
import type { ApiResponse } from "@/shared/types/api-response.js";
import {
  createSectionSchema,
  courseIdParamsSchema,
  updateSectionSchema,
  sectionIdParamsSchema,
  reorderSectionSchema,
} from "./sections.schema.js";
import type { Section } from "./sections.types.js";

export const createSectionController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);
  const input = createSectionSchema.parse(req.body);
  const section = await sectionService.createSection(
    courseId,
    req.auth.userId,
    input,
  );

  const response: ApiResponse<Section> = {
    success: true,
    message: "Section created successfully",
    data: section,
  };

  return res.status(201).json(response);
};

export const getCourseSectionsController: RequestHandler = async (req, res) => {
  const { courseId } = courseIdParamsSchema.parse(req.params);
  const sections = await sectionService.getCourseSections(courseId);

  const response: ApiResponse<Section[]> = {
    success: true,
    message: "Course sections retrieved successfully",
    data: sections,
  };

  return res.status(200).json(response);
};

export const updateSectionController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }
  const { courseId, sectionId } = sectionIdParamsSchema.parse(req.params);
  const input = updateSectionSchema.parse(req.body);

  const updatedSection = await sectionService.updateSection(
    courseId,
    sectionId,
    req.auth.userId,
    input,
  );

  const response: ApiResponse<Section> = {
    success: true,
    message: "Section updated successfully",
    data: updatedSection,
  };

  return res.status(200).json(response);
};

export const deleteSectionController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  const { courseId, sectionId } = sectionIdParamsSchema.parse(req.params);

  const deletedSection = await sectionService.deleteSection(
    courseId,
    sectionId,
    req.auth.userId,
  );

  const response: ApiResponse<Section> = {
    success: true,
    message: "Section deleted successfully",
    data: deletedSection,
  };

  return res.status(200).json(response);
};

export const reorderSectionsController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication is required");
  }

  const { courseId } = courseIdParamsSchema.parse(req.params);
  const input = reorderSectionSchema.parse(req.body);

  const reorderedSections = await sectionService.reorderSections(
    courseId,
    req.auth.userId,
    input,
  );

  const response: ApiResponse<Section[]> = {
    success: true,
    message: "Sections reordered successfully",
    data: reorderedSections,
  };

  return res.status(200).json(response);
};
