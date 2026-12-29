/** Force a valid interleaving: both COUNT queries finish before either account INSERT. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, it } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "@/db/schema-sqlite";

const sqlite = new Database(":memory:");
for (const { tag } of JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")).entries)
  sqlite.exec(readFileSync(`drizzle/${tag}.sql`, "utf8"));
const raw = drizzle(sqlite, { schema });
let waiting = [];
let synchronized = 0;
function barrier(rows) {
  return new Promise((resolve) => {
    waiting.push(() => resolve(rows));
    if (waiting.length === 2) {
      const both = waiting;
      waiting = [];
      both.forEach((release) => {
        release();
      });
    }
  });
}
const db = new Proxy(raw, {
  get(target, key) {
    if (key !== "select") return Reflect.get(target, key);
    return (...args) => {
      const builder = target.select(...args);
      if (!args[0]?.value || synchronized >= 4) return builder;
      synchronized++;
      const from = builder.from.bind(builder);
      builder.from = (...tables) => {
        const query = from(...tables),
          then = query.then.bind(query);
        // biome-ignore lint/suspicious/noThenProperty: force a concurrent SQL schedule for the bootstrap regression
        query.then = (resolve, reject) => then(barrier).then(resolve, reject);
        return query;
      };
      return builder;
    };
  },
});
globalThis.hhBootstrapDb = { db, schema };
const hook = registerHooks({
  resolve(s, c, next) {
    let source;
    if (s === "@/db" || (s === "./index" && c.parentURL?.endsWith("/db/helpers.ts")))
      source = 'export const {db,schema}=globalThis.hhBootstrapDb;export const dialect="sqlite";';
    if (s === "next/headers")
      source =
        "export async function headers(){return new Headers()} export async function cookies(){return {get(){}}}";
    if (source)
      return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
    return next(s, c);
  },
});
const { auth } = await import("@/lib/auth");
await it("bootstrap permits one administrator under a concurrent COUNT schedule", {
  timeout: 30_000,
}, async () => {
  const outcomes = await Promise.all(
    ["bootstrap-one@example.com", "bootstrap-two@example.com"].map((email, index) =>
      auth.api.signUpEmail({
        body: {
          email,
          username: `bootstrap_${index}`,
          password: "bootstrap-password-123",
          name: "Bootstrap",
        },
        asResponse: true,
      }),
    ),
  );

  assert.deepEqual(outcomes.map((response) => response.status).sort(), [200, 403]);
  const rows = sqlite.prepare("SELECT email,role FROM user ORDER BY email").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].role, "admin");
});
after(() => {
  hook.deregister();
  sqlite.close();
  Reflect.deleteProperty(globalThis, "hhBootstrapDb");
});
