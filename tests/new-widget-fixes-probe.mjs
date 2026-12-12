/** Source-level widget scenarios: fixture data and intercepted HTTP only. */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { transformSync } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as schema from "@/db/schema-sqlite";

const sql = new Database(":memory:");
for (const { tag } of JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")).entries)
  sql.exec(readFileSync(`drizzle/${tag}.sql`, "utf8"));
const f = { db: drizzle(sql, { schema }), mode: "", calls: [], speedCalls: 0, active: 0, peak: 0 };
globalThis.hhWidgetAudit = f;
f.react = React;
f.hookStates = [];
f.hookIndex = 0;
f.toolbarRefs = [];
f.toolbarIndex = 0;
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
    if (s === "react" && c.parentURL?.endsWith("/note-toolbar.tsx"))
      source =
        'export const useRef=v=>{const f=globalThis.hhWidgetAudit;const i=f.toolbarIndex++;return f.toolbarRefs[i]??=( {current:v} )};export const useState=v=>[typeof v==="function"?v():v,()=>{}];export const useEffect=()=>{};';
    if (s === "@/lib/use-dismissable" && c.parentURL?.endsWith("/note-toolbar.tsx"))
      source =
        "export const useDismissable=()=>({ref:{current:null},open:false,toggle(){},close(){}});";
    if (s === "react" && c.parentURL?.endsWith("/services-widgets.tsx"))
      source =
        'export const memo=globalThis.hhWidgetAudit.react.memo;export const useRef=v=>{const f=globalThis.hhWidgetAudit;const i=f.hookIndex++;return f.hookStates[i]??={current:v}};export const useCallback=f=>f;export const useEffect=()=>{};export const useState=initial=>{const f=globalThis.hhWidgetAudit;const i=f.hookIndex++;if(!(i in f.hookStates))f.hookStates[i]=initial;return [f.hookStates[i],v=>{f.hookStates[i]=typeof v==="function"?v(f.hookStates[i]):v}];};';
    if (s === "@/db" || (s === "./index" && c.parentURL?.endsWith("/db/helpers.ts")))
      source = 'export const db=globalThis.hhWidgetAudit.db;export const dialect="sqlite";';
    if (s === "@/lib/auth")
      source = 'export const auth={api:{async getSession(){return {user:{id:"owner"}}}}};';
    if (s === "@/lib/geoip")
      source = 'export async function lookupGeo(){return {country:"",asn:"",asName:""}}';
    if (s === "@/lib/speedtest" && c.parentURL?.endsWith("/api/speedtest/route.ts"))
      source =
        'export async function appendSpeedResult(){return []} export async function measureSpeed(){const f=globalThis.hhWidgetAudit;f.speedCalls++;f.active++;f.peak=Math.max(f.peak,f.active);await new Promise(r=>setTimeout(r,5));f.active--;return {pingMs:1,upMbps:1,downMbps:1,at:1,provider:"cloudflare"};}';
    if (s === "@/lib/http")
      source = `export class HttpError extends Error{} export async function httpRequest(url,options={}){
  const f=globalThis.hhWidgetAudit;f.calls.push({url,...options});let data={};let headers=new Headers(),status=200;
  if(f.mode==='speed-nodes'){
    if(url.includes('backend-servers'))data=[{id:1,name:'Broken',server:'https://broken.example.com/'},{id:2,name:'Working',server:'https://working.example.com/'}];
    else {
      const u=new URL(url);const broken=u.hostname==='broken.example.com';
      await new Promise(r=>setTimeout(r,broken?1:8));
      const download=u.pathname.endsWith('garbage.php');
      const body=download?Buffer.alloc(broken?4:Number(u.searchParams.get('ckSize'))*1024*1024):Buffer.alloc(0);
      return {status:200,headers:new Headers({'content-type':download&&!broken?'application/octet-stream':'text/html'}),body,text:''};
    }
  }
  if(f.mode==='speed'){const u=new URL(url);const n=Number(u.searchParams.get('bytes')??0);f.active++;f.peak=Math.max(f.peak,f.active);await new Promise(r=>setTimeout(r,5));f.active--;const body=Buffer.alloc(n);return {status:200,headers:new Headers({'content-type':n?'application/octet-stream':'text/html; charset=UTF-8'}),body,text:''};}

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
  load(u, c, next) {
    if (u.endsWith(".tsx")) {
      let code = transformSync(readFileSync(fileURLToPath(u), "utf8"), {
        loader: "tsx",
        jsx: "automatic",
        format: "esm",
        target: "esnext",
      }).code;
      if (u.endsWith("/services-widgets.tsx")) code += "\nexport {useServiceData,Frame};";
      return { format: "module", source: code, shortCircuit: true };
    }
    return next(u, c);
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
async function check(scenario, fn) {
  f.calls = [];
  try {
    console.log(JSON.stringify({ scenario, ...(await fn()) }));
  } catch (e) {
    console.log(JSON.stringify({ scenario, error: e.message }));
  }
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
await check("traefik-provider-collision", async () => {
  const { normalizeTraefikRouters } = await import("@/lib/traefik");
  const rs = normalizeTraefikRouters([
    { name: "same@docker", status: "enabled" },
    { name: "same@file", status: "disabled" },
  ]);
  return { names: rs.map((r) => r.name), unique: new Set(rs.map((r) => r.name)).size };
});
await check("crowdsec-password-delimiter", async () => {
  const { parseCrowdsecSecret, buildCrowdsecSecret } = await import("@/lib/crowdsec");
  const pw = "pass|suffix";
  return {
    preserved:
      parseCrowdsecSecret(buildCrowdsecSecret("key", "machine", pw)).machinePassword === pw,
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
f.db
  .insert(schema.page)
  .values({
    id: "page",
    userId: "owner",
    title: "Test",
    slug: "test",
    createdAt: now,
    updatedAt: now,
  })
  .run();
f.db
  .insert(schema.widget)
  .values({
    id: "speed",
    pageId: "page",
    type: "speedtest",
    configJson: "{}",
    createdAt: now,
    updatedAt: now,
  })
  .run();
await check("speed-history-concurrent-write", async () => {
  const { appendSpeedResult } = await import("@/lib/speedtest");
  await Promise.all(
    [1, 2].map((at) =>
      appendSpeedResult("speed", { at, pingMs: 1, downMbps: 1, upMbps: 1, provider: "cloudflare" }),
    ),
  );
  const config = JSON.parse(
    sql.prepare("SELECT config_json FROM widget WHERE id='speed'").get().config_json,
  );
  return { points: config.results.length, expected: 2 };
});
await check("speed-invalid-body-runs-test", async () => {
  const { POST } = await import("@/app/api/speedtest/route");
  const before = f.speedCalls;
  const r = await POST(
    new Request("http://localhost:3000/api/speedtest", {
      method: "POST",
      body: JSON.stringify({ widgetId: 123 }),
    }),
  );
  return { status: r.status, speedCalls: f.speedCalls - before };
});
await check("speed-parallel-measurements", async () => {
  const { measureSpeed } = await import("@/lib/speedtest");
  f.mode = "speed";
  f.peak = 0;
  const rs = await Promise.allSettled([1, 2, 3].map(() => measureSpeed()));
  return {
    parallel: f.peak,
    successful: rs.filter((r) => r.status === "fulfilled").length,
    busy: rs.filter((r) => r.status === "rejected" && r.reason.name === "DbLockBusyError").length,
  };
});
await check("speed-node-selection-and-custom-backend", async () => {
  f.mode = "speed-nodes";
  const { resolveSpeedServer } = await import("@/lib/speedtest-providers");
  const selected = await resolveSpeedServer({ provider: "librespeed", serverId: "auto" });
  const { measureSpeed } = await import("@/lib/speedtest");
  const custom = await measureSpeed({
    provider: "librespeed",
    serverId: "custom",
    serverUrl: "https://working.example.com/backend/",
  });
  return {
    selected: selected.id,
    rejectedBroken: f.calls.some((c) => c.url.includes("broken.example.com/garbage.php")),
    customId: custom.serverId,
    customUrl: custom.serverUrl,
    measured: custom.downMbps > 0 && custom.upMbps > 0,
  };
});
await check("mutations-untrusted-origin", async () => {
  const headers = { origin: "https://untrusted.example.com", "sec-fetch-site": "same-site" };
  const { POST: speed } = await import("@/app/api/speedtest/route");
  const a = await speed(
    new Request("http://localhost:3000/api/speedtest", { method: "POST", headers, body: "{}" }),
  );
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
    speedStatus: a.status,
    crowdsecStatus: b.status,
    mockedDeletes: f.calls.filter((c) => c.method === "DELETE").length,
    realDeletion: false,
  };
});
await check("note-rendering", async () => {
  const { NoteWidget } = await import("@/widgets/note");
  const html = (text) =>
    renderToStaticMarkup(React.createElement(NoteWidget, { config: { text, showTitle: false } }));
  const basic = html(
    '**Bold**\n\n<span class="tc-pink">Red</span>\n\n- [x] Done\n\n<script>alert(1)</script>',
  );
  const nested = html('<span class="tc-pink">**Bold**</span>');
  return {
    bold: basic.includes("<strong>Bold</strong>"),
    color: basic.includes("text-error"),
    task: basic.includes("checked"),
    scriptEscaped: !basic.includes("<script>"),
    nestedBold: nested.includes("<strong>Bold</strong>"),
    nestedMarkersVisible: nested.includes("**Bold**"),
  };
});
await check("note-upload-loses-typing", async () => {
  const { MarkdownToolbar } = await import("@/components/grid/note-toolbar");
  let value = "ABC";
  const textarea = { selectionStart: 3, selectionEnd: 3, focus() {}, setSelectionRange() {} };
  f.toolbarRefs = [];
  f.toolbarIndex = 0;
  const props = {
    getTextarea: () => textarea,
    value,
    onChange: (next) => {
      value = next;
    },
  };
  const tree = MarkdownToolbar(props);
  const find = (node) => {
    if (!node) return null;
    if (Array.isArray(node)) {
      for (const n of node) {
        const v = find(n);
        if (v) return v;
      }
      return null;
    }
    if (typeof node === "object") {
      if (node.type === "input" && node.props.type === "file") return node;
      return find(node.props?.children);
    }
    return null;
  };
  const input = find(tree);
  const oldFetch = globalThis.fetch,
    oldRaf = globalThis.requestAnimationFrame;
  let release;
  globalThis.fetch = () =>
    new Promise((r) => {
      release = r;
    });
  globalThis.requestAnimationFrame = (fn) => fn();
  try {
    input.props.onChange({
      target: { files: [new File(["test"], "test.png", { type: "image/png" })], value: "" },
    });
    value = "ABC NEW";
    f.toolbarIndex = 0;
    MarkdownToolbar({ ...props, value });
    textarea.selectionStart = textarea.selectionEnd = value.length;
    release(Response.json({ url: "/api/uploads/fixture.png" }));
    await new Promise((r) => setTimeout(r, 0));
    return { after: value, typingLost: !value.includes("NEW") };
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.requestAnimationFrame = oldRaf;
  }
});
await check("service-old-request-overwrites-new", async () => {
  const { useServiceData: renderServiceHook } = await import("@/widgets/services-widgets");
  f.hookStates = [];
  f.hookIndex = 0;
  const oldFetch = globalThis.fetch;
  const waiting = [];
  globalThis.fetch = () => new Promise((r) => waiting.push(r));
  try {
    const first = renderServiceHook("/api/old", 30000);
    const oldLoad = first.load();
    f.hookIndex = 0;
    const second = renderServiceHook("/api/new", 30000);
    const newLoad = second.load();
    waiting[1](Response.json({ source: "new" }));
    await newLoad;
    waiting[0](Response.json({ source: "old" }));
    await oldLoad;
    return { shownSource: f.hookStates[0].source };
  } finally {
    globalThis.fetch = oldFetch;
  }
});
await check("service-error-hidden-with-stale-data", async () => {
  const { Frame } = await import("@/widgets/services-widgets");
  const html = renderToStaticMarkup(
    React.createElement(
      Frame,
      {
        icon: null,
        title: "Test",
        showTitle: false,
        onRefresh() {},
        ready: true,
        error: "HTTP 401 fixture",
        hasData: true,
        noConnectionText: "none",
      },
      "stale-data",
    ),
  );
  return { errorShown: html.includes("HTTP 401 fixture"), staleShown: html.includes("stale-data") };
});
h.deregister();
sql.close();
