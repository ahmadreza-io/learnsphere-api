ALTER TABLE "lessons" DROP CONSTRAINT "lessons_position_positive_check";--> statement-breakpoint
ALTER TABLE "lessons" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "lessons" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_content_or_resource_check" CHECK (
      (NULLIF(BTRIM("lessons"."content"),'') IS NOT NULL
      OR NULLIF(BTRIM("lessons"."resource_url"),'') IS NOT NULL
      )
      );