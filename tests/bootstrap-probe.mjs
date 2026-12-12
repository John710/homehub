/** Force a valid interleaving: both COUNT queries finish before either account INSERT. */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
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
globalThis.hhBootstrapDb = db;
const hook = registerHooks({
  resolve(s, c, next) {
    let source;
    if (s === "@/db" || (s === "./index" && c.parentURL?.endsWith("/db/helpers.ts")))
      source = 'export const db=globalThis.hhBootstrapDb;export const dialect="sqlite";';
    if (s === "next/headers")
      source =
        "export async function headers(){return new Headers()} export async function cookies(){return {get(){}}}";
    if (source)
      return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
    return next(s, c);
  },
});
const { auth } = await import("@/lib/auth");
const outcomes = await Promise.all(
  ["bootstrap-one@example.com", "bootstrap-two@example.com"].map((email) =>
    auth.api.signUpEmail({
      body: { email, password: "bootstrap-password-123", name: "Bootstrap" },
      asResponse: true,
    }),
  ),
);
console.log(
  JSON.stringify({
    scenario: "parallel-bootstrap-controlled-schedule",
    statuses: outcomes.map((r) => r.status),
    users: sqlite.prepare("SELECT email,role FROM user ORDER BY email").all(),
  }),
);
hook.deregister();
sqlite.close();
