/** Explicit disposable database smoke: never run against application data. */
import assert from "node:assert/strict";

const target = new URL(process.env.DATABASE_URL ?? "file:///missing");
assert.equal(process.env.HH_DISPOSABLE_DATABASE, "1");
assert.equal(target.pathname, "/homehub_audit");
assert.equal(target.hostname, "127.0.0.1");
assert.ok(["33079", "54379"].includes(target.port));
const { db, dialect } = await import("@/db");
const { user, notification, containerStat, systemStat, notificationState } = await import(
  "@/db/schema"
);
const { eq } = await import("drizzle-orm");
try {
  const { auth } = await import("@/lib/auth");
  const registered = await Promise.all(
    ["one", "two"].map((name) =>
      auth.api.signUpEmail({
        body: { email: `${name}@audit.example.com`, name, password: "audit-password-123" },
        asResponse: true,
      }),
    ),
  );
  assert.deepEqual(registered.map((r) => r.status).sort(), [200, 403]);
  const [admin] = await db.select().from(user);
  assert.equal(admin.bootstrapKey, "initial-admin");
  const { ensureStartPage, createNamedPage } = await import("@/lib/page-service");
  const starts = await Promise.all([1, 2, 3].map(() => ensureStartPage(admin.id, "Home")));
  assert.equal(new Set(starts.map((p) => p.id)).size, 1);
  const named = await Promise.all(
    [1, 2, 3, 4].map(() => createNamedPage(admin.id, "Same title", null)),
  );
  assert.equal(new Set(named.map((p) => p.slug)).size, 4);
  const { notifyUser } = await import("@/lib/notify");
  const input = {
    type: "security_new_login",
    titleKey: "test",
    dedupeKey: "same",
    channels: ["bell"],
  };
  await Promise.all([1, 2, 3, 4, 5, 6].map(() => notifyUser(admin.id, input)));
  assert.equal((await db.select().from(notification)).length, 1);
  await db
    .update(notification)
    .set({ readAt: new Date(), activeDedupeKey: null })
    .where(eq(notification.userId, admin.id));
  await notifyUser(admin.id, input);
  assert.equal((await db.select().from(notification)).length, 2);
  const { setNotifyState } = await import("@/lib/notify-state");
  await Promise.all(Array.from({ length: 10 }, (_, i) => setNotifyState("race", { i })));
  assert.equal(
    (await db.select().from(notificationState).where(eq(notificationState.stateKey, "race")))
      .length,
    1,
  );
  const { recordStat } = await import("@/lib/container-stats");
  await Promise.all(
    Array.from({ length: 8 }, () =>
      recordStat("fixture", "race", {
        cpuPercent: 1,
        memUsed: 8589934592,
        memLimit: 17179869184,
        memPercent: 50,
      }),
    ),
  );
  assert.equal(
    (await db.select().from(containerStat).where(eq(containerStat.containerId, "race"))).length,
    1,
  );
  const { recordSystemStat } = await import("@/lib/system-stats");
  await Promise.all(
    Array.from({ length: 8 }, () =>
      recordSystemStat("fixture", { cpuPercent: 1, memPercent: 50, disks: [] }),
    ),
  );
  assert.equal((await db.select().from(systemStat)).length, 1);
  const { withDbLock } = await import("@/lib/db-lock");
  let active = 0,
    peak = 0;
  await Promise.all(
    Array.from({ length: 8 }, () =>
      withDbLock("test-critical", async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
      }),
    ),
  );
  assert.equal(peak, 1);
  console.log(
    JSON.stringify({
      dialect,
      registration: registered.map((r) => r.status),
      namedPages: named.length,
      notificationRows: 2,
      parallelStateWrites: 10,
      parallelContainerSamples: 8,
      parallelSystemSamples: 8,
      criticalSectionPeak: peak,
      status: "PASS",
    }),
  );
} finally {
  await db.$client.end();
}
