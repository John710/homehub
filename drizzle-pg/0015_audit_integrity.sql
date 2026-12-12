ALTER TABLE invite ADD COLUMN reservation_token text;
--> statement-breakpoint
ALTER TABLE invite ADD COLUMN reserved_until timestamp;
--> statement-breakpoint
ALTER TABLE container_stat ALTER COLUMN mem_used TYPE bigint;
--> statement-breakpoint
ALTER TABLE container_stat ALTER COLUMN mem_limit TYPE bigint;
