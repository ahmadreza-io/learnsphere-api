import type { enrollments } from "@/shared/db/schema/index.js";
import type { courses } from "@/shared/db/schema/index.js";

import type {
  CourseIdParams,
  ListMyEnrollmentsQuery,
} from "./enrollments.schema.js";

export type Enrollment = typeof enrollments.$inferSelect;
export type NewEnrollment = typeof enrollments.$inferInsert;

export type StudentEnrollment = Enrollment & {
  course: Pick<
    typeof courses.$inferSelect,
    "id" | "title" | "slug" | "description" | "status" | "publishedAt"
  >;
};

export type EnrollmentPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export type ListMyEnrollmentsResult = {
  enrollments: StudentEnrollment[];
  pagination: EnrollmentPagination;
};

export type { CourseIdParams, ListMyEnrollmentsQuery };
