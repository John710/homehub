CREATE TABLE `system_stat` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`cpu_percent` double DEFAULT 0 NOT NULL,
	`mem_percent` double DEFAULT 0 NOT NULL,
	`disk_percent` double DEFAULT 0 NOT NULL,
	`sampled_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE INDEX `system_stat_sampled_idx` ON `system_stat` (`sampled_at`);
