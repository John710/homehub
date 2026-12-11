CREATE TABLE "image_update" (
	"id" text PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"container_id" text NOT NULL,
	"image" text NOT NULL,
	"update_available" boolean NOT NULL,
	"local_digest" text,
	"remote_digest" text,
	"checked_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "image_update_conn_container_unique" ON "image_update" ("connection_id", "container_id");
