-- Per-host system history: the "System" widget can show the local host or a remote one
-- (a HomeHub agent). An empty connection_id is the local host; a widget of the same page
-- keeps one row stream per connection, so several hosts can be charted side by side.
ALTER TABLE `system_stat` ADD COLUMN `connection_id` varchar(64) NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE INDEX `system_stat_host_idx` ON `system_stat` (`connection_id`, `sampled_at`);
