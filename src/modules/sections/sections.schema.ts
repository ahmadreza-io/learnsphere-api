import { z } from "zod";

// Reusable field validations
const sectionTitleSchema = z
  .string()
  .trim()
  .min(1, "Section title is required")
  .max(200, "Section title cannot exceed 200 characters");

const sectionDescriptionSchema = z
  .string()
  .trim()
  .min(1, "Description cannot be empty")
  .max(5000, "Description cannot exceed 5000 characters")
  .nullable();

// Create section
export const createSectionSchema = z
  .object({
    title: sectionTitleSchema,
    description: sectionDescriptionSchema,
  })
  .strict();

// Update section
export const updateSectionSchema = z
  .object({
    title: sectionTitleSchema,
    description: sectionDescriptionSchema,
  })
  .partial()
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided for an update",
  });

// Validate course ID from route parameters
export const courseIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
  })
  .strict();

// Validate both course ID and section ID
export const sectionIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
    sectionId: z.string().uuid("Invalid section ID"),
  })
  .strict();

export const reorderSectionSchema = z
  .object({
    sectionIds: z
      .array(z.string().uuid("invalid section ID"))
      .min(1, "At least one section ID is required")
      .refine((ids) => new Set(ids).size === ids.length, {
        message: "Section IDs must not contain duplicates",
      }),
  })
  .strict();

export type CreateSectionInput = z.infer<typeof createSectionSchema>;
export type UpdateSectionInput = z.infer<typeof updateSectionSchema>;
export type CourseIdParams = z.infer<typeof courseIdParamsSchema>;
export type SectionIdParams = z.infer<typeof sectionIdParamsSchema>;
export type ReorderSectionsInput = z.infer<typeof reorderSectionSchema>;
