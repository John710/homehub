-- Two-factor authentication (better-auth twoFactor plugin): the enabled flag on
-- the user plus the per-user secret and backup codes table.
ALTER TABLE `user` ADD `two_factor_enabled` boolean DEFAULT false;--> statement-breakpoint
CREATE TABLE `two_factor` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`secret` varchar(191) NOT NULL,
	`backup_codes` text NOT NULL,
	`user_id` varchar(64) NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
	`verified` boolean DEFAULT true,
	`failed_verification_count` int DEFAULT 0,
	`locked_until` datetime
);
--> statement-breakpoint
CREATE INDEX `twoFactor_secret_idx` ON `two_factor` (`secret`);--> statement-breakpoint
CREATE INDEX `twoFactor_userId_idx` ON `two_factor` (`user_id`);
