ALTER TABLE `user` ADD COLUMN `locale` varchar(64);
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `username` varchar(64);
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `display_username` varchar(64);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_username_unique` ON `user` (`username`);
--> statement-breakpoint
CREATE TABLE `api_key` (
 `id` varchar(64) PRIMARY KEY,
 `user_id` varchar(64) NOT NULL,
 `name` varchar(191) NOT NULL,
 `token_hash` varchar(64) NOT NULL,
 `last4` varchar(4) NOT NULL,
 `created_at` datetime NOT NULL,
 `last_used_at` datetime,
 CONSTRAINT `api_key_user_fk` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_key_token_hash_unique` ON `api_key` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `api_key_user_idx` ON `api_key` (`user_id`);
