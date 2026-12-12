/** Run actual handlers against disposable fixtures and assert the audited failure modes stay fixed. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { it } from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
it("keeps bootstrap exclusive under a forced concurrent COUNT schedule", async () => {
  const { stdout } = await run(
    process.execPath,
    ["--import", "./tests/loader.mjs", "tests/bootstrap-probe.mjs"],
    { timeout: 30_000 },
  );
  const result = JSON.parse(stdout);
  assert.deepEqual(result.statuses.slice().sort(), [200, 403]);
  assert.equal(result.users.length, 1);
  assert.equal(result.users[0].role, "admin");
});

it("fixes the audit cases across handlers, background jobs and concurrency", async () => {
  const { stdout } = await run(
    process.execPath,
    ["--import", "./tests/loader.mjs", "tests/round3-probe.mjs"],
    { timeout: 30_000 },
  );
  const rows = new Map(
    stdout
      .trim()
      .split("\n")
      .map((line) => {
        const row = JSON.parse(line);
        return [row.scenario, row];
      }),
  );
  assert.equal(rows.size, 23);
  assert.deepEqual(rows.get("background-cross-owner").calls, []);
  assert.deepEqual(rows.get("background-container-path-injection").calls, []);
  assert.equal(rows.get("cross-origin-create-page").status, 403);
  assert.deepEqual(rows.get("parallel-create-page").outcomes, [201, 201]);
  assert.deepEqual(rows.get("parallel-ensure-start").outcomes, ["ok", "ok"]);
  assert.equal(rows.get("duplicate-connection-patch").status, 409);
  assert.equal(rows.get("connection-url-too-long").accepted, false);
  assert.equal(rows.get("parallel-notification-dedupe").rows, 1);
  assert.equal(rows.get("parallel-notification-dedupe").rearmedRows, 2);
  assert.equal(rows.get("failed-push-reported-success").delivered.push, false);
  assert.equal(rows.get("parallel-stat-dedupe").rows, 1);
  const xui = rows.get("3xui-credential-change-cache").requests;
  assert.ok(xui.some((request: { url: string }) => request.url.endsWith("/login")));
  assert.equal(xui.at(-1).cookie, "session=bob");
  assert.ok(rows.get("3xui-html-treated-as-status").error);
  assert.ok(rows.get("agent-invalid-response").error);
  assert.deepEqual(rows.get("response-widget-background-body").calls, []);
  assert.equal(rows.get("image-update-href-wrong-host").href, "/p/correct-page#w_right-widget");
  const utf8 = rows.get("docker-log-utf8-split");
  assert.equal(utf8.actual, utf8.original);
  assert.equal(rows.get("docker-stream-dns-rebind-and-tls").calls[0].insecureTls, true);
  assert.equal(rows.get("camera-html-forwarded").status, 502);
  assert.equal(rows.get("start-slug-created-by-ordinary-post").slug, "home-2");
  assert.deepEqual(rows.get("parallel-state-upsert").outcomes, ["ok", "ok"]);
  assert.deepEqual(rows.get("parallel-image-update-upsert").outcomes, ["ok", "ok"]);
  const layout = rows.get("layout-over-200-widgets");
  assert.equal(layout.create201stStatus, 201);
  assert.deepEqual(layout.batchSizes, [200, 1]);
  assert.equal(layout.lastY, 200);
  assert.deepEqual(rows.get("certificate-slot-reused").alerts, [
    "old.example.com",
    "replacement.example.com",
  ]);
});
