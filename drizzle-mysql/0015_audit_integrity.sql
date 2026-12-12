ALTER TABLE invite ADD COLUMN reservation_token varchar(64);
--> statement-breakpoint
ALTER TABLE invite ADD COLUMN reserved_until datetime;
--> statement-breakpoint
ALTER TABLE container_stat MODIFY COLUMN mem_used bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE container_stat MODIFY COLUMN mem_limit bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
DELETE c FROM page c LEFT JOIN user p ON c.user_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM widget c LEFT JOIN page p ON c.page_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM status_sample c LEFT JOIN widget p ON c.widget_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM session c LEFT JOIN user p ON c.user_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM account c LEFT JOIN user p ON c.user_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM two_factor c LEFT JOIN user p ON c.user_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM invite c LEFT JOIN user p ON c.created_by=p.id WHERE p.id IS NULL;
--> statement-breakpoint
UPDATE invite c LEFT JOIN user p ON c.used_by=p.id SET c.used_by=NULL WHERE c.used_by IS NOT NULL AND p.id IS NULL;
--> statement-breakpoint
DELETE c FROM integration_connection c LEFT JOIN user p ON c.user_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM notification c LEFT JOIN user p ON c.user_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
DELETE c FROM push_subscription c LEFT JOIN user p ON c.user_id=p.id WHERE p.id IS NULL;
--> statement-breakpoint
ALTER TABLE page ADD CONSTRAINT page_user_fk FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE widget ADD CONSTRAINT widget_page_fk FOREIGN KEY (page_id) REFERENCES page(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE status_sample ADD CONSTRAINT status_sample_widget_fk FOREIGN KEY (widget_id) REFERENCES widget(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE session ADD CONSTRAINT session_user_fk FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE account ADD CONSTRAINT account_user_fk FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE two_factor ADD CONSTRAINT two_factor_user_fk FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE invite ADD CONSTRAINT invite_creator_fk FOREIGN KEY (created_by) REFERENCES user(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE invite ADD CONSTRAINT invite_used_by_fk FOREIGN KEY (used_by) REFERENCES user(id);
--> statement-breakpoint
ALTER TABLE integration_connection ADD CONSTRAINT integration_connection_user_fk FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE notification ADD CONSTRAINT notification_user_fk FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE push_subscription ADD CONSTRAINT push_subscription_user_fk FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE;
