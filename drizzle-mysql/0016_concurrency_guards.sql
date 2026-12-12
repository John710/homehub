ALTER TABLE `user` ADD COLUMN bootstrap_key varchar(64);
--> statement-breakpoint
CREATE UNIQUE INDEX user_bootstrap_unique ON `user` (bootstrap_key);
--> statement-breakpoint
ALTER TABLE notification ADD COLUMN active_dedupe_key varchar(191);
--> statement-breakpoint
CREATE UNIQUE INDEX notification_active_dedupe_unique ON notification (user_id, active_dedupe_key);
