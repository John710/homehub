import { runSecretsMigration } from "./secrets-migration.mjs";

await runSecretsMigration({
  legacy: "homehub",
  keyVariable: "APP_ENCRYPTION_KEY",
  keyEncoding: "base64",
  defaultDatabase: "file:./data/homehub.db",
  targets: [
    { table: "integration_connection", columns: ["secret_blob"] },
    { table: "user", columns: ["vapid_private_key", "shoutrrr_url"] },
  ],
});
