/** Synthetic MMDBs exercise storage and real upload handlers; no provider dataset is redistributed. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "@/db/schema-sqlite";
import { MAX_GEOIP_BYTES } from "@/lib/geoip-types";

// Generated with mmdb-writer from two invented rows, NOT from an IPinfo download.
const synthetic = Buffer.from(
  [
    "AAABAAClAAACAAClAAADAAB4AAAEAAClAAAFAAClAAAGAAClAAAHAAClAAAIAAClAAAJAAClAAAKAAClAAALAAClAAAMAACl",
    "AAANAAClAAAOAAClAAAPAAClAAAQAAClAAARAAClAAASAAClAAATAAClAAAUAAClAAAVAAClAAAWAAClAAAXAAClAAAYAACl",
    "AAAZAAClAAAaAAClAAAbAAClAAAcAAClAAAdAAClAAAeAAClAAAfAAClAAAgAAClAAAhAAClAAAiAAClAAAjAAClAAAkAACl",
    "AAAlAAClAAAmAAClAAAnAAClAAAoAAClAAApAAClAAAqAAClAAArAAClAAAsAAClAAAtAAClAAAuAAClAAAvAAClAAAwAACl",
    "AAAxAAClAAAyAAClAAAzAAClAAA0AAClAAA1AAClAAA2AAClAAA3AAClAAA4AAClAAA5AAClAAA6AAClAAA7AAClAAA8AACl",
    "AAA9AAClAAA+AAClAAA/AAClAABAAAClAABBAAClAABCAAClAABDAAClAABEAAClAABFAAClAABGAAClAABHAAClAABIAACl",
    "AABJAAClAABKAAClAABLAAClAABMAAClAABNAAClAABOAAClAABPAAClAABQAAClAABRAAClAABSAAClAABTAAClAABUAACl",
    "AABVAAClAABWAAClAABXAAClAABYAAClAABZAAClAABaAAClAABbAAClAABcAAClAABdAAClAABeAAClAABfAAClAABgAACl",
    "AABhAAClAABiAAClAABjAAClAABkAAClAABlAAClAABmAAClAABnAAClAAClAABoAABpAAClAABqAAClAABrAAClAABsAACl",
    "AABtAAClAABuAAClAABvAAClAAClAABwAABxAAClAAByAAClAABzAAClAAB0AAClAAB1AAClAAB2AAClAAB3AAClAAClAADh",
    "AAB5AAClAAB6AAClAAClAAB7AAClAAB8AAB9AAClAAB+AAClAAB/AAClAACAAAClAACBAAClAACCAAClAAClAACDAAClAACE",
    "AACFAAClAACGAAClAAClAACHAACIAAClAACJAAClAACKAAClAAClAACLAAClAACMAAClAACNAACOAAClAACPAAClAACQAACl",
    "AACRAAClAACSAAClAACTAAClAACUAAClAACVAAClAACWAAClAAClAACXAACYAAClAACZAAClAACaAAClAAClAACbAAClAACc",
    "AAClAACdAACeAAClAACfAAClAACgAAClAAChAAClAACiAAClAACjAAClAACkAAClAADhAAClAAAAAAAAAAAAAAAAAAAAAExj",
    "b3VudHJ5X2NvZGVCVVNDYXNuRUFTMTIzR2FzX25hbWVJRml4dHVyZSBB4yAAIA0gECAUIBogIqvN701heE1pbmQuY29t6Upu",
    "b2RlX2NvdW50waVLcmVjb3JkX3NpemWhGEppcF92ZXJzaW9uoQZNZGF0YWJhc2VfdHlwZV0DaXBpbmZvIGJ1bmRsZV9sb2Nh",
    "dGlvbl9saXRlLm1tZGJJbGFuZ3VhZ2VzAARbYmluYXJ5X2Zvcm1hdF9tYWpvcl92ZXJzaW9uoQJbYmluYXJ5X2Zvcm1hdF9t",
    "aW5vcl92ZXJzaW9uoEtkZXNjcmlwdGlvbuFCZW5dCVN5bnRoZXRpYyB0ZXN0IHJvd3MsIG5vdCBwcm92aWRlciBkYXRhS2J1",
    "aWxkX2Vwb2NoBAJrHe1l",
  ].join(""),
  "base64",
);
function replaceText(bytes: Buffer, from: string, to: string) {
  assert.equal(from.length, to.length);
  const result = Buffer.from(bytes);
  const offset = result.indexOf(from);
  assert.ok(offset >= 0);
  result.write(to, offset, "utf8");
  return result;
}
const replacement = replaceText(synthetic, "Fixture A", "Fixture B");
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "homehub-ipinfo-"));
process.env.DATA_DIR = directory;
const sqlite = new Database(":memory:");
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
  entries: { tag: string }[];
};
for (const { tag } of journal.entries) sqlite.exec(readFileSync(`drizzle/${tag}.sql`, "utf8"));
const db = drizzle(sqlite, { schema });
const fixture = { db, session: { user: { id: "owner" } } as { user: { id: string } } | null };
Object.assign(globalThis, { "homehub-geo-test": fixture });
const fixtureSource = 'const fixture = globalThis["homehub-geo-test"];';
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/server") return next("next/server.js", context);
    let source: string | undefined;
    if (
      specifier === "@/db" ||
      (specifier === "./index" && context.parentURL?.endsWith("/db/helpers.ts"))
    )
      source = `${fixtureSource}export const db = fixture.db; export const dialect = "sqlite";`;
    if (specifier === "@/lib/auth")
      source = `${fixtureSource}export const auth = {api:{getSession:async()=>fixture.session}};`;
    if (specifier === "next/headers")
      source = "export async function headers(){return new Headers()}";
    if (specifier === "@/i18n/server-messages")
      source = "export async function apiErrorBody(error){return {error,message:error}}";
    if (specifier === "@/lib/db-lock")
      source = "export async function withDbLock(key,fn){return fn()}";
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
});
let geo: typeof import("@/lib/geoip");
let routes: typeof import("../src/app/api/connections/[id]/geoip/route");
before(async () => {
  geo = await import("@/lib/geoip");
  routes = await import("../src/app/api/connections/[id]/geoip/route");
  await db.insert(schema.user).values([
    {
      id: "owner",
      name: "Owner",
      email: "owner@example.test",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: "foreign",
      name: "Other",
      email: "other@example.test",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]);
  for (const [id, userId, providerId] of [
    ["owned", "owner", "crowdsec"],
    ["foreign", "foreign", "crowdsec"],
    ["wrong-kind", "owner", "docker"],
  ]) {
    await db.insert(schema.integrationConnection).values({
      id,
      userId,
      providerId,
      providerKind: "infra",
      baseUrl: "https://service.example",
      authType: "none",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
});
after(async () => {
  hook.deregister();
  Reflect.deleteProperty(globalThis, "homehub-geo-test");
  sqlite.close();
  await fs.rm(directory, { recursive: true, force: true });
});
const context = (id = "owned") => ({ params: Promise.resolve({ id }) });
function request(method = "GET", bytes?: Buffer, headers: HeadersInit = {}) {
  return new Request("http://localhost:3000/api/connections/owned/geoip", {
    method,
    headers,
    ...(bytes ? { body: Uint8Array.from(bytes).buffer } : {}),
  });
}
function stored(id: string) {
  return path.join(directory, "geoip", `${createHash("sha256").update(id).digest("hex")}.mmdb`);
}

describe("optional IPinfo Lite storage", () => {
  it("normalizes only IPinfo fields and never doubles the AS prefix", () => {
    assert.deepEqual(
      geo.normalizeGeoInfo({ country_code: "us", asn: "as00123", as_name: " Test " }),
      { country: "US", asn: "AS123", asName: "Test" },
    );
    assert.equal(
      geo.normalizeGeoInfo({ country: { iso_code: "US" }, autonomous_system_number: 123 }).country,
      "",
    );
    for (const asn of ["AS0", "AS4294967296", "-1", "ASbad"])
      assert.equal(geo.normalizeGeoInfo({ asn }).asn, "");
  });
  it("has no file by default and does not disable a connection's decisions", async () => {
    assert.equal((await geo.geoDatabaseStatus("owned")).present, false);
    assert.deepEqual((await geo.createGeoLookup("owned"))("1.1.1.1"), {
      country: "",
      asn: "",
      asName: "",
    });
  });
  it("reads synthetic IPv4, IPv6 and CIDR; private and invalid addresses stay empty", async () => {
    await geo.replaceGeoDatabase("owned", synthetic);
    const lookup = await geo.createGeoLookup("owned");
    for (const ip of ["1.1.1.1", "1.1.1.0/24", "2606:4700:4700::1111", "2606:4700:4700::/48"])
      assert.deepEqual(lookup(ip), { country: "US", asn: "AS123", asName: "Fixture A" });
    for (const ip of [
      "192.168.1.1",
      "::1",
      "bad",
      "1.1.1.1/-1",
      "1.1.1.1/33",
      "::1/129",
      "1.1.1.1/24/2",
    ])
      assert.equal(lookup(ip).country, "");
    const status = await geo.geoDatabaseStatus("owned");
    assert.equal(status.available, true);
    assert.equal(status.size, synthetic.length);
    assert.ok(status.databaseDate);
  });
  it("refuses corrupt and other-provider schemas without replacing a working file", async () => {
    for (const bytes of [
      Buffer.from("broken"),
      replaceText(synthetic, "ipinfo", "otherx"),
      replaceText(synthetic, "country_code", "country_XXXX"),
    ])
      await assert.rejects(geo.replaceGeoDatabase("owned", bytes), { code: "GEOIP_INVALID" });
    assert.equal((await geo.createGeoLookup("owned"))("1.1.1.1").asName, "Fixture A");
  });
  it("preserves the working file and removes its temporary file after an I/O failure", async () => {
    const original = fs.rename;
    try {
      fs.rename = async () => {
        throw Object.assign(new Error("Fixture write failure"), { code: "EACCES" });
      };
      await assert.rejects(geo.replaceGeoDatabase("owned", replacement), { code: "EACCES" });
    } finally {
      fs.rename = original;
    }
    assert.deepEqual(await fs.readFile(stored("owned")), synthetic);
    assert.equal(
      (await fs.readdir(path.join(directory, "geoip"))).some((name) => name.endsWith(".tmp")),
      false,
    );
  });
  it("keeps connections separate and refreshes the reader after atomic replacement", async () => {
    const snapshot = await geo.createGeoLookup("owned");
    await geo.replaceGeoDatabase("second", replacement);
    assert.equal((await geo.createGeoLookup("second"))("1.1.1.1").asName, "Fixture B");
    assert.equal((await geo.createGeoLookup("owned"))("1.1.1.1").asName, "Fixture A");
    await geo.replaceGeoDatabase("owned", replacement);
    assert.equal((await geo.createGeoLookup("owned"))("1.1.1.1").asName, "Fixture B");
    assert.equal(snapshot("1.1.1.1").asName, "Fixture A");
    await geo.removeGeoDatabase("second");
  });
  it("never treats a connection ID as a file path", async () => {
    await geo.replaceGeoDatabase("../outside", synthetic);
    assert.deepEqual(await fs.readFile(stored("../outside")), synthetic);
    assert.equal((await fs.readdir(directory)).includes("outside"), false);
    await geo.removeGeoDatabase("../outside");
  });
  it("keeps lookups available after storage corruption and reloads a replacement", async () => {
    await fs.writeFile(stored("owned"), "damaged on disk");
    assert.equal((await geo.geoDatabaseStatus("owned")).available, false);
    assert.equal((await geo.createGeoLookup("owned"))("1.1.1.1").country, "");
    await geo.replaceGeoDatabase("owned", synthetic);
    assert.equal((await geo.createGeoLookup("owned"))("1.1.1.1").asn, "AS123");
  });
  it("loads the persistent file from a fresh process without inherited reader caches", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "./tests/loader.mjs",
        "--input-type=module",
        "-e",
        'const geo=await import("@/lib/geoip"); console.log(JSON.stringify({status:await geo.geoDatabaseStatus("owned"),info:(await geo.createGeoLookup("owned"))("1.1.1.1")}));',
      ],
      { encoding: "utf8", env: { ...process.env, DATA_DIR: directory }, timeout: 20_000 },
    );
    assert.equal(result.status, 0, result.stderr);
    const body = JSON.parse(result.stdout.trim().split("\n").at(-1) ?? "{}");
    assert.equal(body.status.available, true);
    assert.equal(body.info.asName, "Fixture A");
  });
});

describe("real per-connection geodatabase handlers", () => {
  it("requires a session and ownership, and accepts only CrowdSec connections", async () => {
    fixture.session = null;
    assert.equal((await routes.GET(request(), context())).status, 401);
    fixture.session = { user: { id: "owner" } };
    for (const id of ["foreign", "missing", "wrong-kind"]) {
      assert.equal((await routes.GET(request(), context(id))).status, 404);
      assert.equal((await routes.PUT(request("PUT", synthetic), context(id))).status, 404);
      assert.equal((await routes.DELETE(request("DELETE"), context(id))).status, 404);
    }
    assert.equal(
      (await routes.PUT(request("PUT", synthetic, { origin: "https://evil.example" }), context()))
        .status,
      403,
    );
  });
  it("rejects declared or streamed oversize data, including a dishonest length", async () => {
    assert.equal(
      (
        await routes.PUT(
          request("PUT", synthetic, { "content-length": String(MAX_GEOIP_BYTES + 1) }),
          context(),
        )
      ).status,
      413,
    );
    let sent = 0;
    let cancelled = false;
    const chunk = new Uint8Array(1024 * 1024);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 70) controller.enqueue(chunk);
        else controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    const input = new Request("http://localhost:3000/api/connections/owned/geoip", {
      method: "PUT",
      body: stream,
      duplex: "half",
      headers: { "content-length": "1" },
    } as RequestInit);
    assert.equal((await routes.PUT(input, context())).status, 413);
    assert.equal(cancelled, true);
  });
  it("cancels a stalled upload and releases its admission slot", async (test) => {
    test.mock.timers.enable({ apis: ["setTimeout"] });
    let cancelled = false;
    try {
      const input = new Request("http://localhost:3000/api/connections/owned/geoip", {
        method: "PUT",
        duplex: "half",
        body: new ReadableStream(
          {
            cancel() {
              cancelled = true;
            },
          },
          { highWaterMark: 0 },
        ),
      } as RequestInit);
      const response = routes.PUT(input, context());
      await new Promise<void>((resolve) => setImmediate(resolve));
      test.mock.timers.tick(30_000);
      assert.equal((await response).status, 400);
      assert.equal(cancelled, true);
      assert.equal((await routes.PUT(request("PUT", synthetic), context())).status, 200);
    } finally {
      test.mock.timers.reset();
    }
  });
  it("uploads, reports status and removes without serving the private file", async () => {
    assert.equal((await routes.PUT(request("PUT", synthetic), context())).status, 200);
    const response = await routes.GET(request(), context());
    const body = (await response.json()) as { geoip: { available: boolean } };
    assert.equal(body.geoip.available, true);
    assert.equal(JSON.stringify(body).includes(directory), false);
    assert.equal((await routes.PUT(request("PUT", Buffer.from("broken")), context())).status, 400);
    assert.equal((await geo.createGeoLookup("owned"))("1.1.1.1").asName, "Fixture A");
    assert.equal((await routes.DELETE(request("DELETE"), context())).status, 200);
    assert.equal((await geo.geoDatabaseStatus("owned")).present, false);
  });
  it("rechecks a connection deleted while the body was being read", async () => {
    const input = new Request("http://localhost:3000/api/connections/owned/geoip", {
      method: "PUT",
      duplex: "half",
      body: new ReadableStream<Uint8Array>(
        {
          async pull(controller) {
            await db
              .delete(schema.integrationConnection)
              .where(eq(schema.integrationConnection.id, "owned"));
            controller.enqueue(synthetic);
            controller.close();
          },
        },
        { highWaterMark: 0 },
      ),
    } as RequestInit);
    assert.equal((await routes.PUT(input, context())).status, 404);
    assert.equal((await geo.geoDatabaseStatus("owned")).present, false);
    await db.insert(schema.integrationConnection).values({
      id: "owned",
      userId: "owner",
      providerId: "crowdsec",
      providerKind: "infra",
      baseUrl: "https://service.example",
      authType: "none",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
  it("deleting a CrowdSec connection removes its file and invalidates the cache", async () => {
    await geo.replaceGeoDatabase("owned", synthetic);
    const { DELETE } = await import("../src/app/api/connections/[id]/route");
    assert.equal((await DELETE(request("DELETE"), context())).status, 200);
    assert.equal((await geo.geoDatabaseStatus("owned")).present, false);
    assert.equal((await geo.createGeoLookup("owned"))("1.1.1.1").country, "");
  });
});
