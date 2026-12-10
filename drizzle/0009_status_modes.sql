-- Merge the "Uptime", "Infra" and "API" widgets into one "Status" widget with a mode.
-- The three did the same kind of thing (watch an address, watch a service, show an answer); the
-- widget now has a `mode`: checks (the old Uptime), service (the old Infra), response (the old API).
UPDATE `widget` SET `type` = 'status', `config_json` = json_object(
  'mode', 'checks',
  'items', json_extract(`config_json`, '$.items'),
  'method', json_extract(`config_json`, '$.method'),
  'expectStatus', json_extract(`config_json`, '$.expectStatus')
) WHERE `type` = 'status';
--> statement-breakpoint
UPDATE `widget` SET `type` = 'status', `config_json` = json_object(
  'mode', 'service',
  'connectionId', json_extract(`config_json`, '$.connectionId'),
  'path', json_extract(`config_json`, '$.path'),
  'label', json_extract(`config_json`, '$.label'),
  'method', json_extract(`config_json`, '$.method'),
  'expectStatus', json_extract(`config_json`, '$.expectStatus')
) WHERE `type` = 'infra';
--> statement-breakpoint
UPDATE `widget` SET `type` = 'status', `config_json` = json_object(
  'mode', 'response',
  'url', json_extract(`config_json`, '$.url'),
  'connectionId', json_extract(`config_json`, '$.connectionId'),
  'method', json_extract(`config_json`, '$.method'),
  'body', json_extract(`config_json`, '$.body'),
  'label', json_extract(`config_json`, '$.label')
) WHERE `type` = 'api';
