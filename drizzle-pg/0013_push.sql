-- Web-push (as in FinApp): per-user VAPID keys and shoutrrr URL on the user, plus the
-- push subscriptions table the bell's push channel delivers to.
ALTER TABLE "user" ADD COLUMN "vapid_public_key" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "vapid_private_key" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "vapid_subject" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "shoutrrr_url" text;--> statement-breakpoint
CREATE TABLE "push_subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp NOT NULL,
	"user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscription_endpoint_unique" ON "push_subscription" ("endpoint");--> statement-breakpoint
CREATE INDEX "push_subscription_user_id_idx" ON "push_subscription" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscription_user_endpoint_unique" ON "push_subscription" ("user_id", "endpoint");
