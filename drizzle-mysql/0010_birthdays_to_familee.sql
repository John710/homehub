-- The "Birthdays" widget (a familee URL) and the "Familee" widget (a connection) show the same list:
-- only the connection-based one stays. A former "Birthdays" widget becomes a "Familee" widget; the
-- address is dropped and the owner's familee connection is filled in when there is one (otherwise
-- the widget asks for a connection, as a new one does).
UPDATE `widget` SET `type` = 'familee', `config_json` = JSON_OBJECT(
  'connectionId', COALESCE((
    SELECT `integration_connection`.`id`
    FROM `integration_connection`
    JOIN `page` ON `page`.`user_id` = `integration_connection`.`user_id`
    WHERE `page`.`id` = `widget`.`page_id`
      AND `integration_connection`.`provider_id` = 'familee'
    LIMIT 1
  ), ''),
  'days', COALESCE(JSON_EXTRACT(`config_json`, '$.days'), 14),
  'title', JSON_EXTRACT(`config_json`, '$.title')
) WHERE `type` = 'birthdays';
