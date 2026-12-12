ALTER TABLE invite ADD COLUMN reservation_token text;
--> statement-breakpoint
ALTER TABLE invite ADD COLUMN reserved_until integer;
