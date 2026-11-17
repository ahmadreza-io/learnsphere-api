import { z } from "zod";

const reviewRatingSchema = z
  .number()
  .int()
  .min(1, "Rating must be at least 1")
  .max(5, "Rating cannot exceed 5");

const reviewCommentSchema = z
  .string()
  .trim()
  .min(1, "Comment cannot be empty")
  .max(2000, "Comment cannot exceed 2000 characters")
  .nullable();

export const createReviewSchema = z
  .object({
    rating: reviewRatingSchema,
    comment: reviewCommentSchema,
  })
  .strict();

export const courseIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
  })
  .strict();

export const listCourseReviewsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type CourseIdParams = z.infer<typeof courseIdParamsSchema>;
export type ListCourseReviewsQuery = z.infer<
  typeof listCourseReviewsQuerySchema
>;
