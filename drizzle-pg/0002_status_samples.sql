CREATE TABLE "status_sample" (
	"id" text PRIMARY KEY NOT NULL,
	"widget_id" text NOT NULL REFERENCES "widget"("id") ON DELETE cascade,
	"url" text NOT NULL,
	"ok" boolean NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"checked_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX "status_sample_widget_idx" ON "status_sample" ("widget_id", "url", "checked_at");
