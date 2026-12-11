CREATE TABLE `image_update` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`connection_id` varchar(64) NOT NULL,
	`container_id` varchar(191) NOT NULL,
	`image` text NOT NULL,
	`update_available` boolean NOT NULL,
	`local_digest` text,
	`remote_digest` text,
	`checked_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `image_update_conn_container_unique` ON `image_update` (`connection_id`, `container_id`);
