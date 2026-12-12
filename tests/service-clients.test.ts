/** Integration protocols and route guards use intercepted HTTP, never live service mutations. */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, describe, it } from "node:test";
import type { integrationConnection } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";

const calls: Array<{
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
}> = [];
let mode = "";
let authCalls = 0;
const fixture = {
  calls,
  request: async (
    url: string,
    options: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {},
  ) => {
    calls.push({ url, ...options });
    let status = 200;
    let data: unknown = {};
    if (mode === "anchor") {
      data = url.endsWith("/api/auth/login") ? { access_token: `token-${calls.length}` } : [];
    }
    if (mode === "log-failure" && url.includes("/querylog")) status = 503;
    if (mode === "tracker-auth") status = 401;
    if (mode === "tracker-compat" && url.includes("filter")) status = 422;
    if (mode === "tracker-compat" && status === 200) data = { data: [] };
    return {
      status,
      headers: new Headers(),
      text: JSON.stringify(data),
      body: Buffer.from(JSON.stringify(data)),
    };
  },
  getSession: async () => {
    authCalls++;
    throw new Error("Untrusted mutation reached authentication");
  },
};
const fixtureGlobal = globalThis as typeof globalThis & { homehubServiceFixture?: typeof fixture };
fixtureGlobal.homehubServiceFixture = fixture;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    let source: string | undefined;
    if (specifier === "next/server") return next("next/server.js", context);
    if (specifier === "@/lib/http")
      source = "export const httpRequest=globalThis.homehubServiceFixture.request;";
    if (specifier === "@/db") source = "export const db={};";
    if (specifier === "@/lib/auth")
      source = "export const auth={api:{getSession:globalThis.homehubServiceFixture.getSession}};";
    if (specifier === "next/headers")
      source = "export async function headers(){return new Headers()}";
    if (specifier === "@/i18n/server-messages")
      source = "export async function apiErrorBody(error){return {error,message:error}}";
    if (source)
      return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
    return next(specifier, context);
  },
});
after(() => {
  hooks.deregister();
  delete fixtureGlobal.homehubServiceFixture;
});
const anchor = await import("@/lib/anchor");
const adguard = await import("@/lib/adguard");
const tracker = await import("@/lib/speedtest-tracker");
const connection = (
  id: string,
  secret = "token",
  baseUrl = "https://one.example.com",
): typeof integrationConnection.$inferSelect => ({
  id,
  userId: "owner",
  providerId: "anchor",
  providerKind: "infra",
  baseUrl,
  authType: "basic",
  secretBlob: encryptSecret(secret),
  extraJson: "{}",
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe("service client protocols", () => {
  it("uses AdGuard protection path and body without changing a real resolver", async () => {
    mode = "";
    calls.length = 0;
    await adguard.setAdguardProtection(connection("adguard"), false);
    assert.equal(new URL(calls[0].url).pathname, "/control/protection");
    assert.deepEqual(JSON.parse(String(calls[0].body)), { enabled: false });
  });
  it("does not hide an unavailable AdGuard query log as an empty list", async () => {
    mode = "log-failure";
    calls.length = 0;
    await assert.rejects(adguard.fetchAdguardState(connection("adguard")), /503/);
  });
  it("binds Anchor tokens to host and credentials and preserves password whitespace", async () => {
    mode = "anchor";
    calls.length = 0;
    const first = connection("anchor-cache", "one@example.com:pass ");
    await anchor.fetchAnchorNotes(first);
    await anchor.fetchAnchorNotes(first);
    await anchor.fetchAnchorNotes({ ...first, baseUrl: "https://two.example.com" });
    await anchor.fetchAnchorNotes({
      ...first,
      secretBlob: encryptSecret("two@example.com:another"),
    });
    const logins = calls.filter((entry) => entry.url.endsWith("/api/auth/login"));
    assert.equal(logins.length, 3);
    assert.equal(JSON.parse(String(logins[0].body)).password, "pass ");
    assert.equal(new URL(logins[1].url).hostname, "two.example.com");
  });
  it("does not retry unauthorized tracker reads as a compatibility fallback", async () => {
    mode = "tracker-auth";
    calls.length = 0;
    await assert.rejects(tracker.fetchSpeedtestTrackerResults(connection("tracker")), /401/);
    assert.equal(calls.length, 1);
  });
  it("keeps tracker compatibility fallback for unsupported filter parameters", async () => {
    mode = "tracker-compat";
    calls.length = 0;
    assert.deepEqual(await tracker.fetchSpeedtestTrackerResults(connection("tracker")), []);
    assert.equal(calls.length, 2);
    assert.equal(new URL(calls[1].url).searchParams.get("page[size]"), "30");
  });
  it("forwards attachments as multipart files to Anchor rather than embedding them in Deltas", async () => {
    mode = "";
    calls.length = 0;
    const file = new File([new Uint8Array([137, 80, 78, 71])], "example.png", {
      type: "image/png",
    });
    await anchor.uploadAnchorImage(connection("upload"), "note-id", file);
    assert.equal(new URL(calls[0].url).pathname, "/api/notes/note-id/attachments");
    const form = await new Response(new Uint8Array(calls[0].body as Buffer), {
      headers: { "content-type": calls[0].headers?.["content-type"] ?? "" },
    }).formData();
    const uploaded = form.get("file");
    assert.ok(uploaded instanceof File);
    assert.equal(uploaded.name, "example.png");
    assert.equal(uploaded.size, file.size);
  });
});

describe("service mutation origins", () => {
  it("rejects all new mutations before authentication and upstream requests", async () => {
    const a = await import("@/app/api/anchor/route");
    const d = await import("@/app/api/adguard/route");
    const s = await import("@/app/api/speedtest-tracker/route");
    calls.length = 0;
    for (const [method, handler] of [
      ["POST", a.POST],
      ["PATCH", a.PATCH],
      ["POST", d.POST],
      ["POST", s.POST],
    ] as const) {
      const response = await handler(
        new Request("http://localhost:3000/api/example", {
          method,
          headers: { origin: "https://untrusted.example.com" },
          body: "{}",
        }),
      );
      assert.equal(response.status, 403);
    }
    assert.equal(authCalls, 0);
    assert.equal(calls.length, 0);
  });
});
