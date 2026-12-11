-- Merge the "Uptime", "Infra" and "API" widgets into one "Status" widget with a mode.
-- The three did the same kind of thing (watch an address, watch a service, show an answer); the
-- widget now has a `mode`: checks (the old Uptime), service (the old Infra), response (the old API).
UPDATE `widget` SET `type` = 'status', `config_json` = JSON_OBJECT(
  'mode', 'checks',
  'items', JSON_EXTRACT(`config_json`, '$.items'),
  'method', JSON_EXTRACT(`config_json`, '$.method'),
  'expectStatus', JSON_EXTRACT(`config_json`, '$.expectStatus')
) WHERE `type` = 'status';
--> statement-breakpoint
UPDATE `widget` SET `type` = 'status', `config_json` = JSON_OBJECT(
  'mode', 'service',
  'connectionId', JSON_EXTRACT(`config_json`, '$.connectionId'),
  'path', JSON_EXTRACT(`config_json`, '$.path'),
  'label', JSON_EXTRACT(`config_json`, '$.label'),
  'method', JSON_EXTRACT(`config_json`, '$.method'),
  'expectStatus', JSON_EXTRACT(`config_json`, '$.expectStatus')
) WHERE `type` = 'infra';
--> statement-breakpoint
UPDATE `widget` SET `type` = 'status', `config_json` = JSON_OBJECT(
  'mode', 'response',
  'url', JSON_EXTRACT(`config_json`, '$.url'),
  'connectionId', JSON_EXTRACT(`config_json`, '$.connectionId'),
  'method', JSON_EXTRACT(`config_json`, '$.method'),
  'body', JSON_EXTRACT(`config_json`, '$.body'),
  'label', JSON_EXTRACT(`config_json`, '$.label')
) WHERE `type` = 'api';
