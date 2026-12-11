-- Notification sources: per-user source switches on the user, and the watchers' state table
-- (last seen snapshots/latches, so a source rings on the transition and re-arms after).
ALTER TABLE `user` ADD `notification_prefs_json` text;--> statement-breakpoint
CREATE TABLE `notification_state` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`state_key` varchar(191) NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_state_key_unique` ON `notification_state` (`state_key`);
