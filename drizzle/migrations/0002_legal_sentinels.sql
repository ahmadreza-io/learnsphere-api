ALTER TABLE "courses" DROP CONSTRAINT "courses_publication_timestamp_check";--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_publication_timestamp_check" CHECK (("courses"."status"='draft' AND "courses"."published_at" IS NULL)
      OR ("courses"."status" IN ('published','archived')  AND "courses"."published_at" IS NOT NULL ));