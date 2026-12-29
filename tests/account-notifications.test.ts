/** Regression checks use a private in-memory database and never contact external services. */
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { it } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "@/db/schema-sqlite";

it("revokes cached sessions immediately and delivers tomorrow and today birthday reminders", async () => {
  const sqlite = new Database(":memory:");
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
    entries: { tag: string }[];
  };
  for (const { tag } of journal.entries) sqlite.exec(readFileSync(`drizzle/${tag}.sql`, "utf8"));
  const fixture = {
    db: drizzle(sqlite, { schema }),
    schema,
    inDays: 1,
    headers: new Headers(),
  };
  const key = "homehub-test-account-notifications";
  Object.assign(globalThis, { [key]: fixture });
  const fixtureSource = `const fixture = globalThis[${JSON.stringify(key)}];`;
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "next/server") return nextResolve("next/server.js", context);
      let source: string | undefined;
      if (specifier === "next-intl/server")
        source = "export async function getTranslations() { return (key) => key; }";
      if (
        specifier === "@/db" ||
        (specifier === "./index" && context.parentURL?.endsWith("/db/helpers.ts"))
      )
        source = `${fixtureSource} export const { db, schema } = fixture; export const dialect = "sqlite";`;
      if (specifier === "next/headers")
        source = `${fixtureSource} export async function headers() { return fixture.headers; } export async function cookies() { return { get() {} }; }`;
      if (
        specifier === "@/lib/connection-http" &&
        context.parentURL?.endsWith("/lib/notify-integrations.ts")
      )
        source = `${fixtureSource} export async function connectionJson() { return { items: [{ id: "person", name: "Birthday", date: "2026-12-13", inDays: fixture.inDays, turns: 30 }] }; }`;
      if (source)
        return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
      return nextResolve(specifier, context);
    },
  });
  try {
    const { auth } = await import("@/lib/auth");
    const signedUp = await auth.api.signUpEmail({
      body: {
        name: "Test",
        username: "regression",
        email: "regression@example.com",
        password: "regression-password-123",
      },
      asResponse: true,
    });
    assert.equal(signedUp.status, 200);
    const cookie = signedUp.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    const headers = new Headers({ cookie });
    const active = await auth.api.getSession({ headers });
    assert.ok(active);
    fixture.db
      .insert(schema.invite)
      .values({
        id: "race-invite",
        code: "one-use",
        createdBy: active.user.id,
        role: "user",
        createdAt: new Date(),
      })
      .run();
    const registrations = await Promise.all(
      ["race-one@example.com", "race-two@example.com"].map((email, index) => {
        const body = {
          name: "Race",
          username: `race_${index}`,
          email,
          password: "regression-password-123",
          inviteCode: "one-use",
        };
        return auth.api.signUpEmail({ body, asResponse: true });
      }),
    );
    assert.equal(
      registrations.filter((response) => response.ok).length,
      1,
      "one invite must create exactly one account",
    );
    const inviteState = sqlite
      .prepare("SELECT used_at, reservation_token FROM invite WHERE id='race-invite'")
      .get() as { used_at: number | null; reservation_token: string | null };
    assert.notEqual(inviteState.used_at, null, "successful signup must consume the invite");
    assert.equal(inviteState.reservation_token, null, "successful signup must release the lease");
    sqlite.prepare("DELETE FROM session WHERE token = ?").run(active.session.token);
    assert.equal(await auth.api.getSession({ headers }), null);

    const signedIn = await auth.api.signInEmail({
      body: { email: "regression@example.com", password: "regression-password-123" },
      asResponse: true,
    });
    assert.equal(signedIn.status, 200);
    fixture.headers = new Headers({
      cookie: signedIn.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; "),
    });
    fixture.db
      .insert(schema.session)
      .values({
        id: "expired-session",
        token: "expired-token",
        userId: active.user.id,
        expiresAt: new Date(Date.now() - 60_000),
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    const sessionsRoute = await import("@/app/api/profile/sessions/route");
    const sessions = (await (await sessionsRoute.GET()).json()) as { sessions: { id: string }[] };
    assert.equal(sessions.sessions.length, 1);
    assert.notEqual(sessions.sessions[0].id, "expired-session");

    const connectionsRoute = await import("@/app/api/connections/route");
    for (const [baseUrl, status] of [
      ["https://agent-one.example.com", 201],
      ["https://agent-two.example.com", 201],
      ["https://agent-one.example.com", 409],
    ] as const) {
      const response = await connectionsRoute.POST(
        new Request("http://localhost/api/connections", {
          method: "POST",
          body: JSON.stringify({
            providerKind: "infra",
            providerId: "agent",
            baseUrl,
            authType: "none",
          }),
        }),
      );
      assert.equal(response.status, status);
    }

    const { generateVAPIDKeys } = await import("web-push");
    const { encryptSecret } = await import("@/lib/crypto");
    const vapid = generateVAPIDKeys();
    sqlite
      .prepare(
        "UPDATE user SET vapid_public_key=?, vapid_private_key=?, vapid_subject=? WHERE id=?",
      )
      .run(
        vapid.publicKey,
        encryptSecret(vapid.privateKey),
        "mailto:test@example.com",
        active.user.id,
      );
    const browserKey = createECDH("prime256v1");
    browserKey.generateKeys();
    fixture.db
      .insert(schema.pushSubscription)
      .values({
        id: "legacy-loopback",
        userId: active.user.id,
        endpoint: "https://127.0.0.1:9/push",
        p256Dh: browserKey.getPublicKey().toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
        createdAt: new Date(),
      })
      .run();
    const { sendPushToAll } = await import("@/lib/push");
    assert.deepEqual(
      await sendPushToAll(active.user.id, "test"),
      { sent: 0, failed: 1 },
      "persisted legacy endpoints must pass the guard at delivery time",
    );
    fixture.db.delete(schema.pushSubscription).run();

    fixture.db
      .insert(schema.page)
      .values({
        id: "start-page",
        userId: active.user.id,
        title: "Home",
        slug: "home",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    const pageRoute = await import("@/app/api/pages/[id]/route");
    const renamed = await pageRoute.PATCH(
      new Request("http://localhost/api/pages/start-page", {
        method: "PATCH",
        body: JSON.stringify({ title: "Renamed" }),
      }),
      { params: Promise.resolve({ id: "start-page" }) },
    );
    assert.equal(((await renamed.json()) as { page: { isStart: boolean } }).page.isStart, true);

    // Both reminder stages must fire once, even when the previous one is still unread.
    fixture.db
      .insert(schema.integrationConnection)
      .values({
        id: "birthday-connection",
        userId: active.user.id,
        providerKind: "pack",
        providerId: "familee",
        baseUrl: "https://familee.example.com",
        authType: "none",
        extraJson: "{}",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    const { watchFamilee } = await import("@/lib/notify-sources");
    await watchFamilee();
    sqlite.exec("DELETE FROM notification_state WHERE state_key LIKE 'familee-poll:%'");
    fixture.inDays = 0;
    await watchFamilee();
    sqlite.exec("DELETE FROM notification_state WHERE state_key LIKE 'familee-poll:%'");
    await watchFamilee();
    const rows = sqlite
      .prepare(
        "SELECT title_key FROM notification WHERE type = 'familee_birthday' ORDER BY title_key",
      )
      .all();
    assert.deepEqual(rows, [
      { title_key: "notifications.items.famileeBirthdayToday" },
      { title_key: "notifications.items.famileeBirthdayTomorrow" },
    ]);
    const notificationsRoute = await import("@/app/api/notifications/route");
    const response = await notificationsRoute.GET(
      new Request("http://localhost/api/notifications?limit=1.5"),
    );
    assert.equal(response.status, 200);
    const answer = (await response.json()) as { notifications: unknown[] };
    assert.equal(answer.notifications.length, 1);
  } finally {
    hook.deregister();
    Reflect.deleteProperty(globalThis, key);
    sqlite.close();
  }
});
