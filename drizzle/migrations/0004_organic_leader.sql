ALTER TABLE "refresh_token" RENAME TO "refresh_tokens";--> statement-breakpoint
ALTER TABLE "refresh_tokens" DROP CONSTRAINT "refresh_token_session_id_sessions_id_fk";
--> statement-breakpoint
DROP INDEX "refresh_tokens_one_unused_per_session_idx";--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_tokens_one_unused_per_session_idx" ON "refresh_tokens" USING btree ("session_id") WHERE "refresh_tokens"."used_at" IS NULL;