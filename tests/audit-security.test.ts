/** Regression tests exercise actual guard boundaries without sending messages to external services. */
import assert from "node:assert/strict";
import http from "node:http";
import { it } from "node:test";
import { notificationGateway } from "@/lib/notification-gateway";
import { shoutrrrTargetsValid, splitShoutrrrTargets } from "@/lib/notify-types";
import { safeNextPath } from "@/lib/redirect";
import { stateKey } from "@/lib/state-key";
import { compatibleMysqlStatement } from "../scripts/mysql-migrate.mjs";

it("keeps multi-chat Telegram parameters separate from multiple target URLs", () => {
  const telegram = "telegram://token@telegram?chats=@one,12345";
  assert.equal(shoutrrrTargetsValid(telegram), true);
  assert.deepEqual(splitShoutrrrTargets(`${telegram},https://example.com/hook`), [
    telegram,
    "https://example.com/hook",
  ]);
  assert.deepEqual(splitShoutrrrTargets(`${telegram}\nhttps://example.com/hook`), [
    telegram,
    "https://example.com/hook",
  ]);
});

it("rejects paths that normalize into an external origin", () => {
  for (const value of [
    "/\\evil.example.com",
    "//evil.example.com",
    "/\t/evil.example.com",
    "https://evil.example.com",
  ])
    assert.equal(safeNextPath(value), undefined);
  assert.equal(safeNextPath("/p/home?x=1#widget"), "/p/home?x=1#widget");
});

it("bounds arbitrary notification keys without collisions or changing existing short keys", () => {
  assert.equal(stateKey("existing-key"), "existing-key");
  const a = `status:${"https://example.com/".repeat(30)}`;
  assert.ok(stateKey(a).length <= 191);
  assert.equal(stateKey(a), stateKey(a));
  assert.notEqual(stateKey(a), stateKey(`${a}other`));
});

it("repairs MySQL bootstrap statements without rewriting published migration files", () => {
  assert.equal(
    compatibleMysqlStatement("params_json text DEFAULT '{}' NOT NULL"),
    "params_json text DEFAULT ('{}') NOT NULL",
  );
  assert.equal(
    compatibleMysqlStatement(
      "CREATE UNIQUE INDEX `push_subscription_user_endpoint_unique` ON t (a,b)",
    ),
    null,
  );
  assert.equal(compatibleMysqlStatement("SELECT 1"), "SELECT 1");
});

it("blocks loopback and metadata before opening a notification tunnel", async () => {
  const gateway = await notificationGateway();
  try {
    for (const target of ["127.0.0.1:9", "169.254.169.254:80", "[::1]:9"]) {
      const status = await new Promise<number>((resolve, reject) => {
        const request = http.request(`http://${gateway.address}`, {
          method: "CONNECT",
          path: target,
          headers: { "Proxy-Authorization": `Bearer ${gateway.token}` },
        });
        request.on("connect", (response, socket) => {
          socket.destroy();
          resolve(response.statusCode ?? 0);
        });
        request.on("error", reject);
        request.end();
      });
      assert.equal(status, 403);
    }
  } finally {
    await gateway.close();
  }
});
