import { z } from "zod";

const courseTitleSchema = z
  .string()
  .trim()
  .min(1, "Course title is required")
  .max(200, "Course title cannot exceed 200 characters");

const courseDescriptionSchema = z
  .string()
  .trim()
  .min(1, "Description cannot be empty")
  .max(5000, "Description cannot exceed 5000 characters")
  .nullable();

// Create course
export const createCourseSchema = z
  .object({
    title: courseTitleSchema,
    description: courseDescriptionSchema,
  })
  .strict(); // Rejecting Unknown Object Keys

//   updated course
export const updateCourseSchema = z
  .object({
    title: courseTitleSchema.optional(),
    description: courseDescriptionSchema.optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided for an update",
  });
// using refine => A request like this should not be accepted: {} , An update must contain at least one field to modify.

// Query parameters for listing courses.
export const listCoursesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    search: z
      .string()
      .max(100, "Search con not exceed 100 characters")
      .optional(),
  })
  .strict();

// Route parameters for retrieving a single course.
export const courseIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
  })
  .strict();

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
export type ListCoursesQuery = z.infer<typeof listCoursesQuerySchema>;
export type CourseIdParams = z.infer<typeof courseIdParamsSchema>;
