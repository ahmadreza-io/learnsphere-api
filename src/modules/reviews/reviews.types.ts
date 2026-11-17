import { reviews } from "@/shared/db/schema/index.js";
import type {
  CreateReviewInput,
  CourseIdParams,
  ListCourseReviewsQuery,
} from "./reviews.schema.js";

export type Review = typeof reviews.$inferSelect;
export type NewReview = typeof reviews.$inferInsert;

export type ReviewPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export type ListCourseReviewsResult = {
  reviews: Review[];
  pagination: ReviewPagination;
};

export type { CreateReviewInput, CourseIdParams, ListCourseReviewsQuery };
