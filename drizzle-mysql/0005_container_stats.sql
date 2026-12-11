CREATE TABLE `container_stat` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`connection_id` varchar(64) NOT NULL,
	`container_id` varchar(191) NOT NULL,
	`cpu_percent` double DEFAULT 0 NOT NULL,
	`mem_used` int DEFAULT 0 NOT NULL,
	`mem_limit` int DEFAULT 0 NOT NULL,
	`sampled_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE INDEX `container_stat_lookup_idx` ON `container_stat` (`connection_id`, `container_id`, `sampled_at`);
