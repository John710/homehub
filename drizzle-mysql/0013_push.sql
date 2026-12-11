-- Web-push (as in FinApp): per-user VAPID keys and shoutrrr URL on the user, plus the
-- push subscriptions table the bell's push channel delivers to.
ALTER TABLE `user` ADD `vapid_public_key` text;--> statement-breakpoint
ALTER TABLE `user` ADD `vapid_private_key` text;--> statement-breakpoint
ALTER TABLE `user` ADD `vapid_subject` varchar(255);--> statement-breakpoint
ALTER TABLE `user` ADD `shoutrrr_url` text;--> statement-breakpoint
CREATE TABLE `push_subscription` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`endpoint` varchar(768) NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` datetime NOT NULL,
	`user_id` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscription_endpoint_unique` ON `push_subscription` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_subscription_user_id_idx` ON `push_subscription` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscription_user_endpoint_unique` ON `push_subscription` (`user_id`, `endpoint`);
