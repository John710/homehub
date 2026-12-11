-- Panel notifications (the header bell): image updates, down checks and later sources.
CREATE TABLE "notification" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
	"type" text NOT NULL,
	"title_key" text NOT NULL,
	"params_json" text DEFAULT '{}' NOT NULL,
	"body_key" text,
	"href" text,
	"dedupe_key" text,
	"read_at" timestamp,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX "notification_user_id_idx" ON "notification" ("user_id");--> statement-breakpoint
CREATE INDEX "notification_user_dedupe_idx" ON "notification" ("user_id", "dedupe_key");
