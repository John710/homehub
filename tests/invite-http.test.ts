/** Real HTTP signup failures and delayed INSERT fencing on temporary SQLite. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { before, describe, it } from "node:test";
import type { BetterAuthPlugin } from "better-auth";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { pauseInsert } from "./invite-pause.mjs";

const origin = "http://localhost:3000";
const file = path.join(mkdtempSync(path.join(os.tmpdir(), "homehub-invites-")), "test.db");
process.env.DATABASE_URL = `file:${file}`;
process.env.AUTH_SECRET = "invite-test-secret-0123456789abcdef";
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.BASE_URL = origin;
process.env.TRUSTED_PROXIES = "192.0.2.254";
process.env.OIDC_ISSUER = "";
process.env.OIDC_CLIENT_ID = "";
process.env.OIDC_CLIENT_SECRET = "";
let auth: typeof import("@/lib/auth").auth;
let db: typeof import("@/db").db;
let schema: typeof import("@/db/schema");
let sqlite: Database.Database;
const ownerId = randomUUID();
let sequence = 0;

function signup(name: string, code: string, fields: Record<string, unknown> = {}) {
  return auth.handler(
    new Request(`${origin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        origin,
        host: "localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": `192.0.2.${++sequence}`,
      },
      body: JSON.stringify({
        email: `${name}@example.com`,
        name,
        username: `fixture_${sequence}`,
        password: "fixture-password-123",
        inviteCode: code,
        ...fields,
      }),
    }),
  );
}
async function invitation(code: string, email: string | null = null) {
  const id = randomUUID();
  await db
    .insert(schema.invite)
    .values({ id, code, email, createdBy: ownerId, createdAt: new Date(), role: "user" });
  return id;
}
async function receipt(id: string) {
  const [row] = await db.select().from(schema.invite).where(eq(schema.invite.id, id));
  assert.ok(row);
  return row;
}
async function user(name: string) {
  const [row] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, `${name}@example.com`));
  return row;
}
before(async () => {
  sqlite = new Database(file);
  sqlite.pragma("foreign_keys=ON");
  migrate(drizzle(sqlite), { migrationsFolder: "drizzle" });
  ({ db } = await import("@/db"));
  schema = await import("@/db/schema");
  await db.insert(schema.user).values({
    id: ownerId,
    name: "Owner",
    email: "owner@example.com",
    emailVerified: false,
    role: "admin",
    bootstrapKey: "initial-admin",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  ({ auth } = await import("@/lib/auth"));
});

describe("HomeHub invitation HTTP lifecycle", () => {
  it("binds new invitations to the recipient email", async () => {
    const id = await invitation("email-bound", "recipient@example.com");
    const mismatch = await signup("wrongrecipient", "email-bound");
    assert.equal(mismatch.status, 403);
    assert.equal((await mismatch.json()).code, "INVITATION_EMAIL_MISMATCH");
    assert.equal((await receipt(id)).usedAt, null);
    assert.equal((await receipt(id)).reservationToken, null);
    assert.equal(await user("wrongrecipient"), undefined);

    assert.equal(
      (await signup("recipient", "email-bound", { email: "Recipient@example.com" })).status,
      200,
    );
    assert.equal((await receipt(id)).usedBy, (await user("recipient"))?.id);
  });

  it("rejects a blank name without consuming the invitation", async () => {
    const id = await invitation("invalid-name");
    const invalid = await signup("nametest", "invalid-name", { name: " " });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, "NAME_REQUIRED");
    assert.equal((await receipt(id)).usedAt, null);
    assert.equal(await user("nametest"), undefined);
  });

  it("requires a valid login as well as an email without consuming the invitation", async () => {
    const id = await invitation("invalid-login");
    for (const username of [undefined, "invalid-login"]) {
      const response = await signup("logintest", "invalid-login", { username });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).code, "INVALID_USERNAME");
    }
    assert.equal((await receipt(id)).usedAt, null);
    assert.equal(await user("logintest"), undefined);
  });

  it("releases user-INSERT failures for retry", async () => {
    const id = await invitation("user-failure");
    sqlite.exec(
      "CREATE TRIGGER fail_user BEFORE INSERT ON user WHEN NEW.email='userretry@example.com' BEGIN SELECT RAISE(ABORT,'fixture user failure'); END;",
    );
    try {
      assert.equal((await signup("userretry", "user-failure")).status, 422);
      assert.equal((await receipt(id)).reservationToken, null);
      assert.equal(await user("userretry"), undefined);
    } finally {
      sqlite.exec("DROP TRIGGER fail_user");
    }
    assert.equal((await signup("userretry", "user-failure")).status, 200);
    assert.equal((await receipt(id)).usedBy, (await user("userretry"))?.id);
  });
  it("undoes early consumption after credential failure despite its restrictive usedBy FK", async () => {
    const id = await invitation("credential-failure");
    sqlite.exec(
      "CREATE TRIGGER fail_credential BEFORE INSERT ON account BEGIN SELECT RAISE(ABORT,'fixture credential failure'); END;",
    );
    try {
      assert.equal((await signup("credentialretry", "credential-failure")).status, 500);
      assert.equal(await user("credentialretry"), undefined);
      const row = await receipt(id);
      assert.equal(row.usedAt, null);
      assert.equal(row.usedBy, null);
      assert.equal(row.reservationToken, null);
    } finally {
      sqlite.exec("DROP TRIGGER fail_credential");
    }
    assert.equal((await signup("credentialretry", "credential-failure")).status, 200);
  });
  it("fences an old delayed INSERT after a successor consumes the invitation", async () => {
    const id = await invitation("delayed");
    const pause = pauseInsert(
      db,
      schema.user,
      (row: { email?: string }) => row.email === "staleold@example.com",
    );
    const old = signup("staleold", "delayed");
    try {
      await pause.waiting;
      await db
        .update(schema.invite)
        .set({ reservedUntil: new Date(0) })
        .where(eq(schema.invite.id, id));
      assert.equal((await signup("stalewinner", "delayed")).status, 200);
      const winnerReceipt = await receipt(id);
      pause.resume();
      assert.equal((await old).status, 403);
      assert.equal(await user("staleold"), undefined);
      assert.deepEqual(await receipt(id), winnerReceipt);
      assert.equal(winnerReceipt.usedBy, (await user("stalewinner"))?.id);
      const orphans = sqlite
        .prepare(
          "SELECT count(*) n FROM account a LEFT JOIN user u ON u.id=a.user_id WHERE u.id IS NULL UNION ALL SELECT count(*) n FROM session s LEFT JOIN user u ON u.id=s.user_id WHERE u.id IS NULL",
        )
        .all() as { n: number }[];
      assert.deepEqual(
        orphans.map((row) => row.n),
        [0, 0],
      );
    } finally {
      pause.resume();
      pause.restore();
    }
  });
  it("keeps consumed after session failure once the credential exists", async () => {
    const id = await invitation("session-failure");
    sqlite.exec(
      "CREATE TRIGGER fail_session BEFORE INSERT ON session BEGIN SELECT RAISE(ABORT,'fixture session failure'); END;",
    );
    try {
      assert.equal((await signup("sessionfailed", "session-failure")).status, 500);
      const created = await user("sessionfailed");
      assert.ok(created);
      assert.equal((await receipt(id)).usedBy, created.id);
      assert.ok((await receipt(id)).usedAt);
    } finally {
      sqlite.exec("DROP TRIGGER fail_session");
    }
  });
  it("registers failure cleanup for OAuth callbacks as well as email signup", () => {
    const plugin = auth.options.plugins?.find((plugin) => plugin.id === "registration-gate") as
      | BetterAuthPlugin
      | undefined;
    const cleanup = plugin?.hooks?.after?.[0];
    assert.ok(cleanup);
    assert.equal(cleanup.matcher({ path: "/callback/oidc" } as never), true);
    assert.equal(cleanup.matcher({ path: "/sign-up/email" } as never), true);
  });
});
