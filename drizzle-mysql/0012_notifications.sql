-- Panel notifications (the header bell): image updates, down checks and later sources.
CREATE TABLE `notification` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`user_id` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
	`type` text NOT NULL,
	`title_key` text NOT NULL,
	`params_json` text DEFAULT '{}' NOT NULL,
	`body_key` text,
	`href` text,
	`dedupe_key` varchar(191),
	`read_at` datetime,
	`created_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notification_user_id_idx` ON `notification` (`user_id`);--> statement-breakpoint
CREATE INDEX `notification_user_dedupe_idx` ON `notification` (`user_id`, `dedupe_key`);
