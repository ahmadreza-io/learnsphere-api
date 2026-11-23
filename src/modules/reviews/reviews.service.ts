import { db } from "@/shared/db/client.js";
import { eq, count, desc, and } from "drizzle-orm";
import { reviews, courses, enrollments } from "@/shared/db/schema/index.js";

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../shared/errors/app.error.js";

import type {
  Review,
  CreateReviewInput,
  ListCourseReviewsQuery,
  ListCourseReviewsResult,
} from "./reviews.types.js";

export const reviewsService = {
  async createReview(
    courseId: string,
    reviewerId: string,
    input: CreateReviewInput,
  ): Promise<Review> {
    return db.transaction(async (tx) => {
      const [course] = await tx
        .select({ id: courses.id, instructorId: courses.instructorId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("share");

      if (!course) {
        throw new NotFoundError("Course not found");
      }

      if (course.instructorId === reviewerId) {
        throw new ForbiddenError("You cannot review your own course");
      }

      const [enrollment] = await tx
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(
          and(
            eq(enrollments.courseId, courseId),
            eq(enrollments.userId, reviewerId),
          ),
        )
        .for("share");

      if (!enrollment) {
        throw new ForbiddenError(
          "You must be enrolled in this course to submit a review",
        );
      }

      // Insert the review.
      //   The unique constraint prevents duplicate reviews.

      const [newReview] = await tx
        .insert(reviews)
        .values({
          courseId,
          reviewerId,
          rating: input.rating,
          comment: input.comment,
        })
        .onConflictDoNothing({
          target: [reviews.reviewerId, reviews.courseId],
        })
        .returning();

      if (!newReview) {
        throw new ConflictError("You have already reviewed this course");
      }

      return newReview;
    });
  },

  async getCourseReviews(
    courseId: string,
    query: ListCourseReviewsQuery,
  ): Promise<ListCourseReviewsResult> {
    const [course] = await db
      .select({
        id: courses.id,
      })
      .from(courses)
      .where(eq(courses.id, courseId));

    if (!course) {
      throw new NotFoundError("Course not found");
    }

    const [courseResult] = await db
      .select({ total: count() })
      .from(reviews)
      .where(eq(reviews.courseId, courseId));

    const total = Number(courseResult?.total ?? 0);

    const offset = (query.page - 1) * query.limit;

    const courseReviews = await db
      .select()
      .from(reviews)
      .where(eq(reviews.courseId, courseId))
      .orderBy(desc(reviews.createdAt), desc(reviews.id))
      .limit(query.limit)
      .offset(offset);

    const totalPages = Math.ceil(total / query.limit);

    return {
      reviews: courseReviews,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1,
      },
    };
  },
};
