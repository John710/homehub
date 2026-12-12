/** Watcher regressions cover batches above the former limits and same-second arrivals. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { it } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "@/db/schema-sqlite";

it("keeps all new users and login fingerprints across inclusive timestamp boundaries", async () => {
  const sqlite = new Database(":memory:");
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
    entries: { tag: string }[];
  };
  for (const { tag } of journal.entries) sqlite.exec(readFileSync(`drizzle/${tag}.sql`, "utf8"));
  const fixture = { db: drizzle(sqlite, { schema }), delivered: [] as string[] };
  const key = "homehub-watermark-test";
  Object.assign(globalThis, { [key]: fixture });
  const fixtureSource = `const fixture=globalThis[${JSON.stringify(key)}];`;
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      let source: string | undefined;
      if (specifier === "@/db")
        source = `${fixtureSource} export const db=fixture.db; export const dialect="sqlite";`;
      if (specifier === "@/lib/notify")
        source = `${fixtureSource} export async function notifyUser(id,input){fixture.delivered.push(input.dedupeKey);}`;
      if (source)
        return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      if (url.endsWith("/lib/notify-sources.ts"))
        return { ...result, source: `${result.source}\nexport {watchNewUsers,watchNewLogins};` };
      return result;
    },
  });
  try {
    const watchers = (await import("@/lib/notify-sources")) as unknown as {
      watchNewUsers(): Promise<void>;
      watchNewLogins(): Promise<void>;
    };
    const { setNotifyState } = await import("@/lib/notify-state");
    const at = Math.floor(Date.now() / 1000) * 1000;
    const addUser = (id: string, createdAt: Date) =>
      fixture.db
        .insert(schema.user)
        .values({
          id,
          name: id,
          email: `${id}@example.com`,
          role: id === "admin" ? "admin" : "user",
          createdAt,
          updatedAt: createdAt,
        })
        .run();
    addUser("admin", new Date(at - 10_000));
    await setNotifyState("security:users", { at: at - 1000, idsAt: [] });
    for (let i = 0; i < 80; i++) addUser(`new-${i}`, new Date(at));
    await watchers.watchNewUsers();
    assert.equal(fixture.delivered.length, 80);
    await watchers.watchNewUsers();
    assert.equal(fixture.delivered.length, 80);
    addUser("same-second-late", new Date(at));
    await watchers.watchNewUsers();
    assert.equal(fixture.delivered.length, 81);
    fixture.delivered.length = 0;
    await setNotifyState("security:logins", { at: at - 1000, seen: {} });
    const addSession = (i: number) =>
      fixture.db
        .insert(schema.session)
        .values({
          id: `session-${i}`,
          token: `token-${i}`,
          userId: "admin",
          ipAddress: `192.0.2.${i}`,
          userAgent: "Audit",
          createdAt: new Date(at),
          updatedAt: new Date(at),
          expiresAt: new Date(at + 3600000),
        })
        .run();
    for (let i = 0; i < 80; i++) addSession(i);
    await watchers.watchNewLogins();
    await watchers.watchNewLogins();
    assert.equal(fixture.delivered.length, 80);
    addSession(80);
    await watchers.watchNewLogins();
    assert.equal(fixture.delivered.length, 81);
  } finally {
    hook.deregister();
    Reflect.deleteProperty(globalThis, key);
    sqlite.close();
  }
});
