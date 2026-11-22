import { z } from "zod";

const lessonTitleSchema = z.string().trim().min(1).max(200);
const lessonContentSchema = z.string().trim().min(1).nullable();
const lessonResourceUrlSchema = z.string().trim().url().nullable();

export const createLessonSchema = z
  .object({
    title: lessonTitleSchema,
    content: lessonContentSchema,
    resourceUrl: lessonResourceUrlSchema,
  })
  .strict()
  .refine((data) => data.content != null || data.resourceUrl != null, {
    message: "A lesson must contain content, a resource URL, or both",
    path: ["content"],
  });

export const updateLessonsSchema = z
  .object({
    title: lessonTitleSchema,
    content: lessonContentSchema,
    resourceUrl: lessonResourceUrlSchema,
  })
  .partial()
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided for an update",
  });

export const courseIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
  })
  .strict();

export const sectionIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
    sectionId: z.string().uuid("Invalid section ID"),
  })
  .strict();

export const lessonIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
    sectionId: z.string().uuid("Invalid section ID"),
    lessonId: z.string().uuid("Invalid lesson ID"),
  })
  .strict();

export type CreateLessonInput = z.infer<typeof createLessonSchema>;
export type UpdateLessonInput = z.infer<typeof updateLessonsSchema>;

export type CourseIdParams = z.infer<typeof courseIdParamsSchema>;
export type SectionIdParams = z.infer<typeof sectionIdParamsSchema>;
export type LessonIdParams = z.infer<typeof courseIdParamsSchema>;
