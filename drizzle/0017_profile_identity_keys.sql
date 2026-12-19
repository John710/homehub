ALTER TABLE "user" ADD COLUMN "locale" TEXT;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "username" TEXT;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "display_username" TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX "user_username_unique" ON "user" ("username");
--> statement-breakpoint
CREATE TABLE "api_key" (
 "id" TEXT PRIMARY KEY,
 "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
 "name" TEXT NOT NULL,
 "token_hash" TEXT NOT NULL,
 "last4" TEXT NOT NULL,
 "created_at" INTEGER NOT NULL,
 "last_used_at" INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX "api_key_token_hash_unique" ON "api_key" ("token_hash");
--> statement-breakpoint
CREATE INDEX "api_key_user_idx" ON "api_key" ("user_id");
