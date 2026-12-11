DROP INDEX "integration_connection_user_provider_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "integration_connection_user_provider_url_unique" ON "integration_connection" ("user_id", "provider_kind", "provider_id", "base_url");
