CREATE TABLE "system_stat" (
	"id" text PRIMARY KEY NOT NULL,
	"cpu_percent" double precision DEFAULT 0 NOT NULL,
	"mem_percent" double precision DEFAULT 0 NOT NULL,
	"disk_percent" double precision DEFAULT 0 NOT NULL,
	"sampled_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX "system_stat_sampled_idx" ON "system_stat" ("sampled_at");
