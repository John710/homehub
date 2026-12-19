ALTER TABLE "user" ADD COLUMN "locale" text;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "username" text;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "display_username" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "user_username_unique" ON "user" ("username");
--> statement-breakpoint
CREATE TABLE "api_key" (
 "id" text PRIMARY KEY,
 "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
 "name" text NOT NULL,
 "token_hash" text NOT NULL,
 "last4" text NOT NULL,
 "created_at" timestamp NOT NULL,
 "last_used_at" timestamp
);
--> statement-breakpoint
CREATE UNIQUE INDEX "api_key_token_hash_unique" ON "api_key" ("token_hash");
--> statement-breakpoint
CREATE INDEX "api_key_user_idx" ON "api_key" ("user_id");
