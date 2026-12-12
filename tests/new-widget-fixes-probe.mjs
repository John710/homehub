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
    if (s === "@/components/providers/confirm-provider")
      source = "export const useConfirm=()=>async()=>false;";
    if (s === "next-intl/server") source = "export const getTranslations=async()=>key=>key;";
    if (s === "react" && c.parentURL?.endsWith("/services-widgets.tsx"))
      source =
        'export const memo=globalThis.hhWidgetAudit.react.memo;export const useMemo=f=>f();export const useRef=v=>{const f=globalThis.hhWidgetAudit;const i=f.hookIndex++;return f.hookStates[i]??={current:v}};export const useCallback=f=>f;export const useEffect=()=>{};export const useState=initial=>{const f=globalThis.hhWidgetAudit;const i=f.hookIndex++;if(!(i in f.hookStates))f.hookStates[i]=initial;return [f.hookStates[i],v=>{f.hookStates[i]=typeof v==="function"?v(f.hookStates[i]):v}];};';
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
    legacyText: basic.includes("Red") && !basic.includes("&lt;span"),
    task: basic.includes("checked"),
    scriptEscaped: !basic.includes("<script>"),
    nestedBold: nested.includes("<strong>Bold</strong>"),
    nestedMarkersVisible: nested.includes("**Bold**"),
  };
});
await check("note-upload-loses-typing", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost:3000",
    pretendToBeVisual: true,
  });
  const names = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "MutationObserver",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "IS_REACT_ACT_ENVIRONMENT",
  ];
  const saved = new Map(
    names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  for (const name of names)
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value:
        name === "IS_REACT_ACT_ENVIRONMENT"
          ? true
          : name === "getComputedStyle"
            ? dom.window.getComputedStyle.bind(dom.window)
            : name === "requestAnimationFrame"
              ? dom.window.requestAnimationFrame.bind(dom.window)
              : name === "cancelAnimationFrame"
                ? dom.window.cancelAnimationFrame.bind(dom.window)
                : dom.window[name],
    });
  dom.window.Range.prototype.getClientRects = () => [];
  dom.window.Range.prototype.getBoundingClientRect = () => ({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    width: 0,
    height: 0,
  });
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  let value =
    "ABC\n\n- [x] Task\n\n| A | B |\n| --- | --- |\n| one | two |\n\n```js\nconst n = 1;\n```";
  const { NoteEditor } = await import("@/components/grid/note-editor");
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.getElementById("root"));
  // biome-ignore lint/correctness/noComponentHookFactories: this fixture component is mounted once in a disposable DOM
  function Harness() {
    const [current, set] = React.useState(value);
    return React.createElement(NoteEditor, {
      value: current,
      onChange(next) {
        value = next;
        set(next);
      },
    });
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 30));
  const oldFetch = globalThis.fetch;
  let release;
  try {
    await React.act(async () => {
      root.render(React.createElement(Harness));
      await tick();
    });
    await React.act(tick);
    const singleVisual =
      document.querySelectorAll('[contenteditable="true"]').length === 1 &&
      document.querySelectorAll("textarea").length === 0;
    const view = document.querySelector(".tiptap").editor.view;
    globalThis.fetch = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const file = document.querySelector('input[type="file"]');
    Object.defineProperty(file, "files", {
      configurable: true,
      value: [new File(["test"], "test.png", { type: "image/png" })],
    });
    await React.act(async () => {
      file.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    await React.act(async () => {
      view.dispatch(view.state.tr.insertText(" NEW", view.state.doc.content.size - 1));
    });
    await React.act(async () => {
      release(Response.json({ url: "/api/uploads/fixture.png" }));
      await tick();
    });
    await React.act(async () => {
      document.querySelector('[aria-label="noteToolbar.viewCode"]').click();
    });
    const singleSource =
      document.querySelectorAll("textarea").length === 1 &&
      document.querySelectorAll('[contenteditable="true"]').length === 0;
    const clean = !/<(?:p|span|mark|img)\b/.test(value);
    await React.act(async () => {
      document.querySelector('[aria-label="noteToolbar.viewPreview"]').click();
      await tick();
    });
    return {
      after: value,
      typingLost: !value.includes("NEW"),
      image: value.includes("/api/uploads/fixture.png"),
      singleVisual,
      singleSource,
      clean,
      restoredVisual: document.querySelectorAll('[contenteditable="true"]').length === 1,
      table: Boolean(document.querySelector("table")),
      task: value.includes("[x]"),
      codeBlock: value.includes("```js"),
    };
  } finally {
    globalThis.fetch = oldFetch;
    await React.act(async () => root.unmount());
    await tick();
    dom.window.close();
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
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
await check("crowdsec-bounded-render", async () => {
  const { CrowdsecWidget } = await import("@/widgets/services-widgets");
  f.hookStates = [
    {
      decisions: Array.from({ length: 12000 }, (_, i) => ({
        id: i + 1,
        value: `fixture-address-${i}`,
        type: "ban",
        scope: "Ip",
        country: "US",
        asName: "",
        asn: "",
        origin: "test",
        duration: "",
        expiresAt: null,
      })),
      canUnban: false,
      deletedCount: 0,
    },
  ];
  f.hookIndex = 0;
  const markup = renderToStaticMarkup(CrowdsecWidget({ config: { connectionId: "fixture" } }));
  return {
    rows: (markup.match(/<li\b/g) ?? []).length,
    first: markup.includes("fixture-address-0"),
    hidden: !markup.includes("fixture-address-50<"),
    total: markup.includes("12000"),
  };
});
h.deregister();
sql.close();
