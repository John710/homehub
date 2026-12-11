CREATE TABLE `user` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` varchar(191) NOT NULL,
	`email_verified` boolean DEFAULT false NOT NULL,
	`image` text,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	`role` text DEFAULT ('user'),
	`banned` boolean,
	`ban_reason` text,
	`ban_expires` datetime
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`expires_at` datetime NOT NULL,
	`token` varchar(191) NOT NULL,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);
--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);
--> statement-breakpoint
CREATE TABLE `account` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` datetime,
	`refresh_token_expires_at` datetime,
	`scope` text,
	`password` text,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime,
	`updated_at` datetime
);
--> statement-breakpoint
CREATE TABLE `page` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`user_id` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
	`title` text NOT NULL,
	`slug` varchar(191) NOT NULL,
	`icon` text,
	`position` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `page_user_id_slug_unique` ON `page` (`user_id`, `slug`);
--> statement-breakpoint
CREATE INDEX `page_user_id_idx` ON `page` (`user_id`);
--> statement-breakpoint
CREATE TABLE `widget` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`page_id` varchar(64) NOT NULL REFERENCES `page`(`id`) ON DELETE cascade,
	`type` text NOT NULL,
	`provider_id` text,
	`config_json` text NOT NULL DEFAULT ('{}'),
	`layout_x` int NOT NULL DEFAULT 0,
	`layout_y` int NOT NULL DEFAULT 0,
	`layout_w` int NOT NULL DEFAULT 2,
	`layout_h` int NOT NULL DEFAULT 2,
	`layout_extra_json` text NOT NULL DEFAULT ('{}'),
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE INDEX `widget_page_id_idx` ON `widget` (`page_id`);
--> statement-breakpoint
CREATE TABLE `integration_connection` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`user_id` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
	`provider_kind` varchar(64) NOT NULL,
	`provider_id` varchar(191) NOT NULL,
	`base_url` varchar(191) NOT NULL,
	`auth_type` text NOT NULL,
	`secret_blob` text,
	`extra_json` text NOT NULL DEFAULT ('{}'),
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `integration_connection_user_provider_unique` ON `integration_connection` (`user_id`, `provider_kind`, `provider_id`);
--> statement-breakpoint
CREATE INDEX `integration_connection_user_id_idx` ON `integration_connection` (`user_id`);
--> statement-breakpoint
CREATE TABLE `invite` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`code` varchar(191) NOT NULL,
	`created_by` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
	`role` varchar(191) NOT NULL DEFAULT 'user',
	`expires_at` datetime,
	`used_by` varchar(64) REFERENCES `user`(`id`),
	`used_at` datetime,
	`created_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invite_code_unique` ON `invite` (`code`);
--> statement-breakpoint
CREATE TABLE `setting` (
	`key` varchar(191) PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL DEFAULT ('{}')
);
