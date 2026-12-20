/** Service authentication, credential cache and mutation boundaries on intercepted transport. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, it } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "@/db/schema-sqlite";

const sql = new Database(":memory:");
for (const { tag } of JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")).entries)
  sql.exec(readFileSync(`drizzle/${tag}.sql`, "utf8"));
const f = { db: drizzle(sql, { schema }), mode: "", calls: [] };
globalThis.hhServiceFixture = f;
const h = registerHooks({
  resolve(s, c, next) {
    let source;
    if (s === "next/server") return next("next/server.js", c);
    if (s === "next/headers")
      source =
        "export async function headers(){return new Headers()} export async function cookies(){return {get(){}}}";
    if (s === "next-intl")
      source =
        'export const useTranslations=()=>key=>key;export const useLocale=()=>"ru";export const hasLocale=(list,v)=>list.includes(v);';
    if (s === "next-intl/server") source = "export const getTranslations=async()=>key=>key;";
    if (s === "@/db" || (s === "./index" && c.parentURL?.endsWith("/db/helpers.ts")))
      source = 'export const db=globalThis.hhServiceFixture.db;export const dialect="sqlite";';
    if (s === "@/lib/auth")
      source = 'export const auth={api:{async getSession(){return {user:{id:"owner"}}}}};';
    if (s === "@/lib/geoip")
      source =
        'export async function createGeoLookup(){return () => ({country:"",asn:"",asName:""})}';
    if (s === "@/lib/http")
      source = `export class HttpError extends Error{} export async function httpRequest(url,options={}){
  const f=globalThis.hhServiceFixture;f.calls.push({url,...options});let data={};let headers=new Headers(),status=200;
  if(f.mode==='databasus'){
   if(url.includes('/sessions')){headers.set('set-cookie','databasus_session='+JSON.parse(options.body).email+'; Path=/');data={};}
   else if(url.includes('/workspaces'))data=[{id:'workspace'}];
   else if(url.includes('/databases'))data=[{id:'database',name:'Test'}];
   else data=[{id:'backup',databaseId:'database',status:'COMPLETED',createdAt:'2026-12-12T00:00:00Z'}];
  }
  if(f.mode==='zerobyte'){
   if(url.endsWith('/repositories'))data=[{id:'repo',shortId:'repo-short',name:'Test'}];
   else if(url.endsWith('/backups')){status=403;data={error:'forbidden'};}else data=[];
  }
  if(f.mode==='crowdsec'){if(url.endsWith('/login'))data={token:'token-for-'+JSON.parse(options.body).machine_id};}
  if(f.mode==='traefik'){if(url.endsWith('/version'))data={Version:'test'};else data=[];}
  return {status,headers,text:JSON.stringify(data),body:Buffer.from(JSON.stringify(data))};
 }`;
    if (source)
      return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
    return next(s, c);
  },
});
const { encryptSecret } = await import("@/lib/crypto");
const conn = (id, secret, baseUrl = "https://one.example.com") => ({
  id,
  userId: "owner",
  providerId: id,
  providerKind: "infra",
  baseUrl,
  authType: "basic",
  secretBlob: encryptSecret(secret),
  extraJson: "{}",
  createdAt: new Date(),
  updatedAt: new Date(),
});
const assertions = {
  "databasus-switch-credentials": (r) => {
    assert.equal(r.newLogin, true);
    assert.equal(r.cookie, "databasus_session=bob@example.com");
  },
  "databasus-switch-host": (r) => {
    assert.equal(r.newLogin, true);
    assert.equal(r.cookieForwarded, undefined);
  },
  "traefik-auth-ignored": (r) => assert.equal(r.credentialHeaders, 3),
  "crowdsec-switch-host-token": (r) => {
    assert.equal(r.requests[0].method, "POST");
    assert.equal(r.requests.at(-1).authorization, "Bearer token-for-new-machine");
  },
  "mutations-untrusted-origin": (r) => {
    assert.equal(r.crowdsecStatus, 403);
    assert.equal(r.mockedDeletes, 0);
  },
};
async function check(name, operation) {
  await it(name, { timeout: 30_000 }, async () => {
    f.calls = [];
    sql.exec("SAVEPOINT regression_case");
    try {
      if (name === "zerobyte-backups-forbidden") {
        await assert.rejects(operation, /403/);
        return;
      }
      assert.ok(assertions[name], "Every migrated scenario must have an assertion");
      assertions[name](await operation());
    } finally {
      sql.exec("ROLLBACK TO regression_case; RELEASE regression_case");
    }
  });
}
await check("databasus-switch-credentials", async () => {
  f.mode = "databasus";
  const { fetchDatabasus } = await import("@/lib/databasus");
  const c = conn("db", "alice@example.com:pass");
  await fetchDatabasus(c);
  f.calls = [];
  await fetchDatabasus({ ...c, secretBlob: encryptSecret("bob@example.com:pass") });
  return {
    newLogin: f.calls.some((c) => c.url.includes("/sessions")),
    cookie: f.calls.find((c) => c.url.includes("/workspaces"))?.headers.cookie,
  };
});
await check("databasus-switch-host", async () => {
  f.mode = "databasus";
  const { fetchDatabasus } = await import("@/lib/databasus");
  const c = conn("db-host", "alice@example.com:pass");
  await fetchDatabasus(c);
  f.calls = [];
  await fetchDatabasus({ ...c, baseUrl: "https://replacement.example.com" });
  return {
    newLogin: f.calls.some((c) => c.url.includes("/sessions")),
    cookieForwarded: f.calls[0]?.headers.cookie,
  };
});
await check("zerobyte-backups-forbidden", async () => {
  f.mode = "zerobyte";
  const { fetchZerobyte } = await import("@/lib/zerobyte");
  const r = await fetchZerobyte(conn("zb", "zb_fixture"));
  return { threw: false, repositories: r.repositories.length, backups: r.backups.length };
});
await check("traefik-auth-ignored", async () => {
  f.mode = "traefik";
  const { fetchTraefik } = await import("@/lib/traefik");
  await fetchTraefik({
    ...conn("traefik", "test-password"),
    extraJson: JSON.stringify({ username: "test-user" }),
  });
  return {
    requests: f.calls.length,
    credentialHeaders: f.calls.filter((c) => c.headers?.Authorization || c.headers?.authorization)
      .length,
  };
});
await check("crowdsec-switch-host-token", async () => {
  f.mode = "crowdsec";
  const { deleteCrowdsecDecision } = await import("@/lib/crowdsec");
  const c = conn("crowdsec", "key|old-machine:password");
  await deleteCrowdsecDecision(c, 123);
  f.calls = [];
  await deleteCrowdsecDecision(
    {
      ...c,
      baseUrl: "https://replacement.example.com",
      secretBlob: encryptSecret("key|new-machine:new-password"),
    },
    123,
  );
  return {
    requests: f.calls.map((c) => ({
      url: c.url,
      method: c.method,
      authorization: c.headers?.authorization,
    })),
    realDeletion: false,
  };
});
const now = new Date();
f.db
  .insert(schema.user)
  .values({
    id: "owner",
    email: "owner@example.com",
    name: "Owner",
    createdAt: now,
    updatedAt: now,
  })
  .run();
await check("mutations-untrusted-origin", async () => {
  const headers = { origin: "https://untrusted.example.com", "sec-fetch-site": "same-site" };
  const c = { ...conn("csrf-crowdsec", "key|machine:password"), providerId: "crowdsec" };
  f.db.insert(schema.integrationConnection).values(c).run();
  f.mode = "crowdsec";
  f.calls = [];
  const { POST: crowdsec } = await import("@/app/api/crowdsec/route");
  const b = await crowdsec(
    new Request("http://localhost:3000/api/crowdsec", {
      method: "POST",
      headers,
      body: JSON.stringify({ connectionId: c.id, decisionId: 123 }),
    }),
  );
  return {
    crowdsecStatus: b.status,
    mockedDeletes: f.calls.filter((c) => c.method === "DELETE").length,
    realDeletion: false,
  };
});
after(() => {
  h.deregister();
  sql.close();
  Reflect.deleteProperty(globalThis, "hhServiceFixture");
});
