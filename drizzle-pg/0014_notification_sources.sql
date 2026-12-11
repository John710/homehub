-- Notification sources: per-user source switches on the user, and the watchers' state table
-- (last seen snapshots/latches, so a source rings on the transition and re-arms after).
ALTER TABLE "user" ADD COLUMN "notification_prefs_json" text;--> statement-breakpoint
CREATE TABLE "notification_state" (
	"id" text PRIMARY KEY NOT NULL,
	"state_key" text NOT NULL,
	"value_json" text DEFAULT '{}' NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "notification_state_key_unique" ON "notification_state" ("state_key");
