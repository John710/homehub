/** Real connection form behavior when a saved connection's optional file upload must be retried. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import React, { act } from "react";

const { JSDOM } = createRequire(import.meta.url)("jsdom");
const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost:3000" });
for (const name of [
  "window",
  "document",
  "navigator",
  "Node",
  "Element",
  "HTMLElement",
  "Event",
  "MouseEvent",
])
  Object.defineProperty(globalThis, name, {
    value: dom.window[name],
    configurable: true,
    writable: true,
  });
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const hook = registerHooks({
  resolve(specifier, context, next) {
    let source: string | undefined;
    if (specifier === "next-intl")
      source = "const t=(key,values)=>key; export const useTranslations=()=>t;";
    if (specifier === "@/components/providers/confirm-provider")
      source = "export const useConfirm=()=>async()=>true;";
    if (specifier === "@/components/image-field") source = "export const ImageField=()=>null;";
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith(".tsx"))
      return {
        format: "module",
        source: transformSync(readFileSync(fileURLToPath(url), "utf8"), {
          loader: "tsx",
          jsx: "automatic",
          format: "esm",
          target: "esnext",
        }).code,
        shortCircuit: true,
      };
    return next(url, context);
  },
});
const { createRoot } = await import("react-dom/client");
const { ConnectionsManager } = await import("@/components/connections/connections-manager");
const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
  hook.deregister();
  dom.window.close();
});

it("keeps the saved ID and selected file after upload failure, then retries without a duplicate connection", async () => {
  let created = 0,
    updated = 0,
    uploaded = 0;
  const file = new File(["fixture"], "ipinfo_lite.mmdb");
  const connection = {
    id: "saved",
    providerKind: "infra",
    providerId: "crowdsec",
    baseUrl: "http://crowdsec:8080",
    authType: "apikey_header",
    extra: {},
    hasSecret: true,
  };
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === "/api/connections" && init?.method === "POST") {
      created++;
      return Response.json({ connection });
    }
    if (url === "/api/connections/saved" && init?.method === "PATCH") {
      updated++;
      return Response.json({ connection });
    }
    if (url === "/api/connections/saved/geoip" && init?.method === "PUT") {
      assert.equal(init.body, file);
      uploaded++;
      return uploaded === 1
        ? Response.json({ message: "Invalid database fixture" }, { status: 400 })
        : Response.json({ geoip: { available: true } });
    }
    if (url === "/api/connections/saved/geoip")
      return Response.json({
        geoip: { present: false, available: false, size: 0, databaseDate: null, modifiedAt: null },
      });
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${url}`);
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(React.createElement(ConnectionsManager, { initialConnections: [] })),
    );
    const provider = Array.from(container.querySelectorAll<HTMLSelectElement>("select")).find(
      (select) => Array.from(select.options).some((option) => option.value === "crowdsec"),
    );
    assert.ok(provider);
    await act(async () => {
      provider.value = "crowdsec";
      provider.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    const picker = container.querySelector<HTMLInputElement>('input[type="file"]');
    assert.ok(picker);
    Object.defineProperty(picker, "files", { value: [file], configurable: true });
    await act(async () => picker.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
    const form = container.querySelector("form");
    assert.ok(form);
    await act(async () =>
      form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })),
    );
    assert.equal(created, 1);
    assert.equal(uploaded, 1);
    assert.match(container.textContent ?? "", /Invalid database fixture/);
    await act(async () =>
      form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })),
    );
    assert.equal(created, 1);
    assert.equal(updated, 1);
    assert.equal(uploaded, 2);
    assert.equal(container.querySelector('input[type="file"]'), null);
    assert.doesNotMatch(container.textContent ?? "", /Invalid database fixture/);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
