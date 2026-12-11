CREATE TABLE `status_sample` (
	`id` varchar(64) PRIMARY KEY NOT NULL,
	`widget_id` varchar(64) NOT NULL REFERENCES `widget`(`id`) ON DELETE cascade,
	`url` text NOT NULL,
	`ok` boolean NOT NULL,
	`latency_ms` int DEFAULT 0 NOT NULL,
	`checked_at` datetime NOT NULL
);
--> statement-breakpoint
CREATE INDEX `status_sample_widget_idx` ON `status_sample` (`widget_id`, `checked_at`);
