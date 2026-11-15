import { z } from "zod";

export const courseIdParamsSchema = z
  .object({
    courseId: z.string().uuid("Invalid course ID"),
  })
  .strict();

export const listMyEnrollmentsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type CourseIdParams = z.infer<typeof courseIdParamsSchema>;
export type ListMyEnrollmentsQuery = z.infer<
  typeof listMyEnrollmentsQuerySchema
>;
