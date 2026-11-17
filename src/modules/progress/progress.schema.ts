import { z } from "zod";

export const courseIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid Course ID"),
  })
  .strict();

export const courseLessonParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid Course ID"),
    lessonId: z.string().uuid("Invalid Lesson ID"),
  })
  .strict();

export type CourseIdParams = z.infer<typeof courseIdParamsSchema>;
export type CourseLessonParams = z.infer<typeof courseLessonParamsSchema>;
