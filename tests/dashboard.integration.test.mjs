/** Dashboard route, background-job and concurrency contracts on disposable data. */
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
const f = {
  db: drizzle(sql, { schema }),
  calls: [],
  mode: "",
  userId: "owner",
  headers: new Headers(),
};
globalThis.hhDashboardFixture = f;
const hook = registerHooks({
  resolve(s, c, next) {
    let source;
    if (s === "next/server") return next("next/server.js", c);
    if (s === "@/db" || (s === "./index" && c.parentURL?.endsWith("/db/helpers.ts")))
      source = 'export const db=globalThis.hhDashboardFixture.db;export const dialect="sqlite";';
    if (s === "@/lib/auth")
      source =
        'export const auth={api:{async getSession(){return {user:{id:globalThis.hhDashboardFixture.userId,role:"admin"},session:{token:"fixture"}}}}};';
    if (s === "next/headers")
      source =
        "export async function headers(){return globalThis.hhDashboardFixture.headers;} export async function cookies(){return {get(){}};}";
    if (s === "next-intl/server")
      source = "export async function getTranslations(){return key=>key;}";
    if (s === "@/lib/push")
      source = "export async function sendPushToAll(){return {sent:0,failed:1}};";
    if (s === "@/lib/registry" && c.parentURL?.endsWith("/lib/image-updates.ts"))
      source =
        'export async function checkUpdate(){return {supported:true,updateAvailable:true,current:"old",latest:"new"}};';
    if (s === "@/lib/http")
      source = `export class HttpError extends Error{} export async function httpStream(url,options){globalThis.hhDashboardFixture.calls.push({url,insecureTls:options.insecureTls});return {response:new Response("log\\n"),close(){}};} export async function httpRequest(url,opts={}){
 const f=globalThis.hhDashboardFixture; f.calls.push({url,method:opts.method,body:opts.body,headers:opts.headers});
 let data={};let headers=new Headers();let text;
 if(f.mode==='host-invalid')data={message:'not a metrics endpoint'};
 if(f.mode==='xui' || f.mode==='xui-html'){
 if(url.endsWith('/csrf-token'))data={};
 else if(url.endsWith('/login')){headers.set('set-cookie', 'session='+JSON.parse(opts.body).username+'; Path=/');data={success:true};}
 else if(f.mode==='xui-html')text='<html>Sign in</html>';
 else data={success:true,obj:{cpu:0.2,xray:{state:'inactive'}}};
 }
 if(f.mode==='docker'){
 if(url.includes('/stats'))data={memory_stats:{usage:100,limit:1000}};
 else if(url.includes('/images/'))data={RepoDigests:['demo/app@sha256:old']};
 else data={Config:{Image:'demo/app:latest'},Image:'sha256:old'};
 }
 if(f.mode==='camera'){text='<script>document.title="upstream-html"</script>';headers.set('content-type','text/html');}
 text??=JSON.stringify(data);return {status:200,headers,text,body:Buffer.from(text),url};}`;
    if (source)
      return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
    return next(s, c);
  },
});
const now = new Date();
for (const id of ["owner", "other"])
  f.db
    .insert(schema.user)
    .values({
      id,
      name: id,
      email: `${id}@example.com`,
      role: "admin",
      createdAt: now,
      updatedAt: now,
    })
    .run();
const { encryptSecret } = await import("@/lib/crypto");
function connection(id, userId = "owner", providerId = "docker", extra = {}) {
  return {
    id,
    userId,
    providerKind: "infra",
    providerId,
    baseUrl: `https://${id}.example.com`,
    authType: "bearer",
    secretBlob: encryptSecret("test-token"),
    extraJson: JSON.stringify(extra),
    createdAt: now,
    updatedAt: now,
  };
}
function addPage(id = "page", userId = "owner", slug = id) {
  f.db
    .insert(schema.page)
    .values({ id, userId, title: id, slug, position: 0, createdAt: now, updatedAt: now })
    .run();
}
function addWidget(id, config, type = "container", pageId = "page") {
  f.db
    .insert(schema.widget)
    .values({
      id,
      pageId,
      type,
      configJson: JSON.stringify(config),
      createdAt: now,
      updatedAt: now,
    })
    .run();
}
const assertions = {
  "background-cross-owner": (r) => assert.deepEqual(r.calls, []),
  "background-container-path-injection": (r) => assert.deepEqual(r.calls, []),
  "cross-origin-create-page": (r) => assert.equal(r.status, 403),
  "parallel-create-page": (r) => assert.deepEqual(r.outcomes, [201, 201]),
  "parallel-ensure-start": (r) => assert.deepEqual(r.outcomes, ["ok", "ok"]),
  "duplicate-connection-patch": (r) => assert.equal(r.status, 409),
  "connection-url-too-long": (r) => assert.equal(r.accepted, false),
  "parallel-notification-dedupe": (r) => {
    assert.equal(r.rows, 1);
    assert.equal(r.rearmedRows, 2);
  },
  "failed-push-reported-success": (r) => assert.equal(r.delivered.push, false),
  "parallel-stat-dedupe": (r) => assert.equal(r.rows, 1),
  "3xui-credential-change-cache": (r) => {
    assert.ok(r.requests.some((q) => q.url.endsWith("/login")));
    assert.equal(r.requests.at(-1).cookie, "session=bob");
  },
  "response-widget-background-body": (r) => assert.deepEqual(r.calls, []),
  "image-update-href-wrong-host": (r) => assert.equal(r.href, "/p/correct-page#w_right-widget"),
  "docker-log-utf8-split": (r) => assert.equal(r.actual, r.original),
  "docker-stream-dns-rebind-and-tls": (r) => assert.equal(r.calls[0].insecureTls, true),
  "camera-html-forwarded": (r) => assert.equal(r.status, 502),
  "start-slug-created-by-ordinary-post": (r) => assert.equal(r.slug, "home-2"),
  "parallel-state-upsert": (r) => assert.deepEqual(r.outcomes, ["ok", "ok"]),
  "parallel-image-update-upsert": (r) => assert.deepEqual(r.outcomes, ["ok", "ok"]),
  "layout-over-200-widgets": (r) => {
    assert.equal(r.create201stStatus, 201);
    assert.deepEqual(r.batchSizes, [200, 1]);
    assert.equal(r.lastY, 200);
  },
  "certificate-slot-reused": (r) =>
    assert.deepEqual(r.alerts, ["old.example.com", "replacement.example.com"]),
};
async function scenario(name, operation) {
  await it(name, { timeout: 30_000 }, async () => {
    f.calls = [];
    sql.exec("SAVEPOINT regression_case");
    try {
      const rejected = {
        "3xui-html-treated-as-status": /Invalid 3x-ui status response/,
        "agent-invalid-response": /Invalid agent metrics response/,
      };
      if (rejected[name]) {
        await assert.rejects(operation, rejected[name]);
        return;
      }
      assert.ok(assertions[name], "Every migrated scenario must have an assertion");
      const result = await operation();
      assertions[name](result);
    } finally {
      sql.exec("ROLLBACK TO regression_case; RELEASE regression_case");
    }
  });
}

addPage();
await scenario("background-cross-owner", async () => {
  const c = connection("foreign-conn", "other");
  f.db.insert(schema.integrationConnection).values(c).run();
  addWidget("foreign-ref", { connectionId: c.id, items: [{ id: "secret-container" }] });
  f.mode = "docker";
  const { runContainerStatsChecks } = await import("@/lib/container-stats");
  await runContainerStatsChecks();
  return {
    calls: f.calls.map((x) => ({ url: x.url, credentialApplied: !!x.headers?.Authorization })),
    samples: sql.prepare("select count(*) n from container_stat").get().n,
  };
});
await scenario("background-container-path-injection", async () => {
  sql.exec("DELETE FROM widget");
  f.db.insert(schema.integrationConnection).values(connection("path-conn")).run();
  addWidget("path-ref", { connectionId: "path-conn", items: [{ id: "../version?ignored=" }] });
  const { runContainerStatsChecks } = await import("@/lib/container-stats");
  await runContainerStatsChecks();
  return { calls: f.calls.map((x) => x.url) };
});
await scenario("cross-origin-create-page", async () => {
  const { POST } = await import("@/app/api/pages/route");
  const response = await POST(
    new Request("https://homehub.example.com/api/pages", {
      method: "POST",
      headers: {
        origin: "https://untrusted.example.com",
        "content-type": "text/plain",
        "sec-fetch-site": "same-site",
      },
      body: JSON.stringify({ title: "Cross origin" }),
    }),
  );
  return { status: response.status };
});
await scenario("parallel-create-page", async () => {
  const { POST } = await import("@/app/api/pages/route");
  const r = await Promise.allSettled(
    [1, 2].map(() =>
      POST(
        new Request("http://localhost/api/pages", {
          method: "POST",
          body: JSON.stringify({ title: "Simultaneous" }),
        }),
      ),
    ),
  );
  return { outcomes: r.map((x) => (x.status === "fulfilled" ? x.value.status : x.reason.message)) };
});
await scenario("parallel-ensure-start", async () => {
  const { ensureStartPage } = await import("@/lib/page-service");
  const r = await Promise.allSettled([
    ensureStartPage("other", "Home"),
    ensureStartPage("other", "Home"),
  ]);
  return { outcomes: r.map((x) => (x.status === "fulfilled" ? "ok" : x.reason.message)) };
});
await scenario("duplicate-connection-patch", async () => {
  const c1 = connection("conn-one"),
    c2 = connection("conn-two");
  f.db.insert(schema.integrationConnection).values([c1, c2]).run();
  const { PATCH } = await import("@/app/api/connections/[id]/route");
  try {
    const res = await PATCH(
      new Request("http://localhost/api/connections/conn-two", {
        method: "PATCH",
        body: JSON.stringify({ baseUrl: c1.baseUrl }),
      }),
      { params: Promise.resolve({ id: c2.id }) },
    );
    return { status: res.status };
  } catch (e) {
    return { unhandled: e.message };
  }
});
await scenario("connection-url-too-long", async () => {
  const { connectionCreateSchema } = await import("@/lib/connections");
  const baseUrl = `https://example.com/${"x".repeat(210)}`;
  return {
    length: baseUrl.length,
    accepted: connectionCreateSchema.safeParse({
      providerKind: "infra",
      providerId: "docker",
      baseUrl,
      authType: "none",
    }).success,
  };
});
await scenario("parallel-notification-dedupe", async () => {
  const { notifyUser } = await import("@/lib/notify");
  await Promise.all(
    [1, 2].map(() =>
      notifyUser("owner", {
        type: "security_new_login",
        titleKey: "test",
        dedupeKey: "same-event",
        channels: ["bell"],
      }),
    ),
  );
  const rows = sql
    .prepare("SELECT COUNT(*) n FROM notification WHERE dedupe_key='same-event'")
    .get().n;
  const first = sql.prepare("SELECT id FROM notification WHERE dedupe_key='same-event'").get();
  const { PATCH } = await import("@/app/api/notifications/route");
  await PATCH(
    new Request("http://localhost:3000/api/notifications", {
      method: "PATCH",
      body: JSON.stringify({ id: first.id }),
    }),
  );
  await notifyUser("owner", {
    type: "security_new_login",
    titleKey: "test",
    dedupeKey: "same-event",
    channels: ["bell"],
  });
  return {
    rows,
    rearmedRows: sql
      .prepare("SELECT COUNT(*) n FROM notification WHERE dedupe_key='same-event'")
      .get().n,
  };
});
await scenario("failed-push-reported-success", async () => {
  const { notifyUser } = await import("@/lib/notify");
  return {
    delivered: await notifyUser("owner", {
      type: "security_new_login",
      titleKey: "test",
      channels: ["push"],
    }),
  };
});
await scenario("parallel-stat-dedupe", async () => {
  const { recordStat } = await import("@/lib/container-stats");
  await Promise.all(
    [1, 2].map(() =>
      recordStat("conn-one", "parallel", {
        cpuPercent: 1,
        memUsed: 1,
        memLimit: 2,
        memPercent: 50,
      }),
    ),
  );
  return {
    rows: sql.prepare("SELECT COUNT(*) n FROM container_stat WHERE container_id='parallel'").get()
      .n,
  };
});
await scenario("3xui-credential-change-cache", async () => {
  f.mode = "xui";
  const { fetchXuiStatus } = await import("@/lib/three-x-ui");
  const c = {
    ...connection("xui", "owner", "3x-ui"),
    secretBlob: encryptSecret("alice:password-a"),
  };
  await fetchXuiStatus(c);
  f.calls = [];
  await fetchXuiStatus({ ...c, secretBlob: encryptSecret("bob:password-b") });
  return { requests: f.calls.map((x) => ({ url: x.url, cookie: x.headers?.cookie })) };
});
await scenario("3xui-html-treated-as-status", async () => {
  f.mode = "xui-html";
  const { fetchXuiStatus } = await import("@/lib/three-x-ui");
  return {
    returned: await fetchXuiStatus({
      ...connection("xui-html", "owner", "3x-ui"),
      secretBlob: encryptSecret("opaque-token"),
    }),
  };
});
await scenario("agent-invalid-response", async () => {
  f.mode = "host-invalid";
  const { fetchHostMetrics } = await import("@/lib/host-metrics");
  return { returned: await fetchHostMetrics(connection("bad-agent", "owner", "agent")) };
});
await scenario("response-widget-background-body", async () => {
  f.mode = "";
  const rowid = "response-widget";
  addWidget(
    rowid,
    {
      mode: "response",
      url: "http://service.example.com/task",
      method: "POST",
      body: '{"required":true}',
    },
    "status",
  );
  const { checkWidget } = await import("@/lib/uptime-service");
  await checkWidget(
    f.db
      .select()
      .from(schema.widget)
      .where((await import("drizzle-orm")).eq(schema.widget.id, rowid))
      .get(),
  );
  return { calls: f.calls };
});
await scenario("image-update-href-wrong-host", async () => {
  f.mode = "docker";
  sql.exec("DELETE FROM widget");
  addPage("correct-page");
  addWidget(
    "wrong-widget",
    { connectionId: "conn-two", items: [{ id: "shared-name" }] },
    "container",
    "page",
  );
  addWidget(
    "right-widget",
    { connectionId: "conn-one", items: [{ id: "shared-name" }] },
    "container",
    "correct-page",
  );
  const { checkContainerUpdate } = await import("@/lib/image-updates");
  await checkContainerUpdate(connection("conn-one"), "shared-name");
  return {
    href: sql.prepare("SELECT href FROM notification WHERE type='image_update'").get()?.href,
  };
});
await scenario("docker-log-utf8-split", async () => {
  const { DockerLogDemuxer } = await import("@/lib/docker");
  const demux = new DockerLogDemuxer();
  const bytes = Buffer.from("Привет");
  return {
    original: bytes.toString(),
    actual: demux.push(bytes.subarray(0, 1)) + demux.push(bytes.subarray(1)) + demux.flush(),
  };
});
await scenario("docker-stream-dns-rebind-and-tls", async () => {
  const c = connection("stream");
  c.extraJson = JSON.stringify({ allowInsecureTls: true });
  f.db.insert(schema.integrationConnection).values(c).run();
  const { GET } = await import("@/app/api/docker/logs/route");
  const res = await GET(
    new Request("http://localhost/api/docker/logs?connectionId=stream&id=container"),
  );
  return { status: res.status, text: await res.text(), calls: f.calls };
});
await scenario("camera-html-forwarded", async () => {
  f.mode = "camera";
  const c = connection("camera", "owner", "homeassistant");
  f.db.insert(schema.integrationConnection).values(c).run();
  const { GET } = await import("@/app/api/homeassistant/camera/route");
  const res = await GET(
    new Request(
      "http://localhost/api/homeassistant/camera?connectionId=camera&entityId=camera.test",
    ),
  );
  return { status: res.status, type: res.headers.get("content-type"), body: await res.text() };
});
await scenario("start-slug-created-by-ordinary-post", async () => {
  const { POST } = await import("@/app/api/pages/route");
  const res = await POST(
    new Request("http://localhost/api/pages", {
      method: "POST",
      body: JSON.stringify({ title: "Home" }),
    }),
  );
  return { status: res.status, slug: (await res.json()).page?.slug };
});
await scenario("parallel-state-upsert", async () => {
  const { setNotifyState } = await import("@/lib/notify-state");
  const r = await Promise.allSettled([
    setNotifyState("race-state", { n: 1 }),
    setNotifyState("race-state", { n: 2 }),
  ]);
  return { outcomes: r.map((x) => (x.status === "fulfilled" ? "ok" : x.reason.message)) };
});
await scenario("parallel-image-update-upsert", async () => {
  f.mode = "docker";
  const { checkContainerUpdate } = await import("@/lib/image-updates");
  const r = await Promise.allSettled(
    [1, 2].map(() => checkContainerUpdate(connection("conn-one"), "race-image")),
  );
  return { outcomes: r.map((x) => (x.status === "fulfilled" ? "ok" : x.reason.message)) };
});
await scenario("layout-over-200-widgets", async () => {
  addPage("many-widgets");
  for (let i = 0; i < 200; i++) addWidget(`many-${i}`, { text: "note" }, "note", "many-widgets");
  const { POST } = await import("@/app/api/pages/[id]/widgets/route");
  const created = await POST(
    new Request("http://localhost/api/pages/many-widgets/widgets", {
      method: "POST",
      body: JSON.stringify({ type: "note", config: { text: "note" } }),
    }),
    { params: Promise.resolve({ id: "many-widgets" }) },
  );
  const lastId = (await created.json()).widget.id;
  const { PUT } = await import("@/app/api/pages/[id]/layout/route");
  const sizes = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    sizes.push(JSON.parse(options.body).items.length);
    return PUT(new Request(`http://localhost${url}`, options), {
      params: Promise.resolve({ id: "many-widgets" }),
    });
  };
  try {
    const { saveLayoutBatches } = await import("@/lib/layout-save");
    await saveLayoutBatches(
      "many-widgets",
      Array.from({ length: 201 }, (_, i) => ({
        id: i === 200 ? lastId : `many-${i}`,
        x: 0,
        y: i,
        w: 3,
        h: 2,
      })),
    );
  } finally {
    globalThis.fetch = original;
  }
  return {
    create201stStatus: created.status,
    batchSizes: sizes,
    lastY: sql.prepare("SELECT layout_y FROM widget WHERE id=?").get(lastId).layout_y,
  };
});
await scenario("certificate-slot-reused", async () => {
  const { checkStatusCert } = await import("@/lib/notify-sources");
  for (const label of ["old.example.com", "replacement.example.com"])
    await checkStatusCert({
      userId: "owner",
      widgetId: "cert-widget",
      index: 0,
      url: `https://${label}`,
      label,
      href: "/",
      days: 10,
    });
  return {
    alerts: sql
      .prepare("SELECT params_json FROM notification WHERE type='cert_expiring'")
      .all()
      .map((r) => JSON.parse(r.params_json).label),
  };
});
after(() => {
  hook.deregister();
  sql.close();
  Reflect.deleteProperty(globalThis, "hhDashboardFixture");
});
