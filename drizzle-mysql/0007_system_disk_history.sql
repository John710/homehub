-- Per-disk usage history for the "System" widget: a server may have more than one disk.
-- The column keeps a JSON array of { mount, device, percent } for each real filesystem found
-- on the host (see src/lib/system-metrics.ts); disk_percent stays as the root disk's value.
ALTER TABLE `system_stat` ADD COLUMN `disks_json` text NOT NULL DEFAULT ('[]');
