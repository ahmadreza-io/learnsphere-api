import { db } from "@/shared/db/client.js";
import { count, eq, desc } from "drizzle-orm";
import type {
  Enrollment,
  ListMyEnrollmentsQuery,
  ListMyEnrollmentsResult,
  StudentEnrollment,
} from "./enrollments.types.js";
import { courses, enrollments } from "@/shared/db/schema/index.js";
import { NotFoundError, ConflictError } from "@/shared/errors/app.error.js";

export const enrollmentService = {
  async createEnrollment(
    courseId: string,
    studentId: string,
  ): Promise<Enrollment> {
    return db.transaction(async (tx) => {
      const [course] = await tx
        .select({ id: courses.id, status: courses.status })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("share");

      if (!course || course.status !== "published") {
        throw new NotFoundError("Published course not found");
      }

      //   Create the enrollment.
      // The database unique constraint prevents duplicate enrollments.

      const [newEnrollment] = await tx
        .insert(enrollments)
        .values({ userId: studentId, courseId })
        .onConflictDoNothing({
          target: [enrollments.userId, enrollments.courseId],
        })
        .returning();

      //  No returned row means the student was already enrolled.

      if (!newEnrollment) {
        throw new ConflictError("You are already enrolled in this course");
      }

      return newEnrollment;
    });
  },

  async getMyEnrollments(
    studentId: string,
    query: ListMyEnrollmentsQuery,
  ): Promise<ListMyEnrollmentsResult> {
    // 1. Count this student's total enrollments.
    const [countResult] = await db
      .select({ total: count() })
      .from(enrollments)
      .where(eq(enrollments.userId, studentId));

    const total = Number(countResult?.total ?? 0);

    const offset = (query.page - 1) * query.limit;

    const enrollmentRows: StudentEnrollment[] = await db
      .select({
        id: enrollments.id,
        userId: enrollments.userId,
        courseId: enrollments.courseId,
        enrolledAt: enrollments.enrolledAt,

        course: {
          id: courses.id,
          title: courses.title,
          slug: courses.slug,
          description: courses.description,
          status: courses.status,
          publishedAt: courses.publishedAt,
        },
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(eq(enrollments.userId, studentId))
      .orderBy(desc(enrollments.enrolledAt), desc(enrollments.id))
      .limit(query.limit)
      .offset(offset);

    //   Calculate pagination metadata.
    const totalPages = Math.ceil(total / query.limit);

    return {
      enrollments: enrollmentRows,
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
