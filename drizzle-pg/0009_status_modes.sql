-- Merge the "Uptime", "Infra" and "API" widgets into one "Status" widget with a mode.
-- The three did the same kind of thing (watch an address, watch a service, show an answer); the
-- widget now has a `mode`: checks (the old Uptime), service (the old Infra), response (the old API).
UPDATE "widget" SET "type" = 'status', "config_json" = jsonb_build_object(
  'mode', 'checks',
  'items', ("config_json"::jsonb -> 'items'),
  'method', ("config_json"::jsonb ->> 'method'),
  'expectStatus', ("config_json"::jsonb -> 'expectStatus')
)::text WHERE "type" = 'status';
--> statement-breakpoint
UPDATE "widget" SET "type" = 'status', "config_json" = jsonb_build_object(
  'mode', 'service',
  'connectionId', ("config_json"::jsonb ->> 'connectionId'),
  'path', ("config_json"::jsonb ->> 'path'),
  'label', ("config_json"::jsonb ->> 'label'),
  'method', ("config_json"::jsonb ->> 'method'),
  'expectStatus', ("config_json"::jsonb -> 'expectStatus')
)::text WHERE "type" = 'infra';
--> statement-breakpoint
UPDATE "widget" SET "type" = 'status', "config_json" = jsonb_build_object(
  'mode', 'response',
  'url', ("config_json"::jsonb ->> 'url'),
  'connectionId', ("config_json"::jsonb ->> 'connectionId'),
  'method', ("config_json"::jsonb ->> 'method'),
  'body', ("config_json"::jsonb -> 'body'),
  'label', ("config_json"::jsonb ->> 'label')
)::text WHERE "type" = 'api';
