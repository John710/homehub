CREATE TABLE "container_stat" (
	"id" text PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"container_id" text NOT NULL,
	"cpu_percent" double precision DEFAULT 0 NOT NULL,
	"mem_used" integer DEFAULT 0 NOT NULL,
	"mem_limit" integer DEFAULT 0 NOT NULL,
	"sampled_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX "container_stat_lookup_idx" ON "container_stat" ("connection_id", "container_id", "sampled_at");
