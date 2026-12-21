/** Actual React lifecycle regressions for service widgets; transport is intercepted, hooks are real. */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, it } from "node:test";
import { act } from "react";
import { dom, h, mount } from "./dom-fixture.mjs";

// Only the domain's labels and locale are fixed; React state/effects remain the real implementation.
const translations = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next-intl")
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const useTranslations=()=>key=>key;export const useLocale=()=>"ru";',
      };
    return next(specifier, context);
  },
});
after(() => translations.deregister());
const { useServiceData } = await import("@/lib/use-service-data");
const { TraefikWidget, CrowdsecWidget } = await import("@/widgets/services-widgets");
const { ConfirmProvider } = await import("@/components/providers/confirm-provider");
function ServiceReader({ url }) {
  const { data } = useServiceData(url, 0);
  return h("output", null, data?.source ?? "loading");
}
const withinConfirm = (node) => h(ConfirmProvider, null, node);

it("service-old-request-overwrites-new: late old responses cannot replace a new resource", async () => {
  const waiting = [];
  globalThis.fetch = () => new Promise((resolve) => waiting.push(resolve));
  const view = await mount(h(ServiceReader, { url: "/api/old" }));
  await view.render(h(ServiceReader, { url: "/api/new" }));
  assert.equal(waiting.length, 2);
  await act(async () => {
    waiting[1](Response.json({ source: "new" }));
  });
  assert.equal(view.container.textContent, "new");
  await act(async () => {
    waiting[0](Response.json({ source: "old" }));
  });
  assert.equal(view.container.textContent, "new");
});

it("shares an in-flight read between subscribers and retains it when one leaves", async () => {
  let complete;
  let calls = 0;
  let signal;
  globalThis.fetch = (_, options) => {
    calls++;
    signal = options.signal;
    return new Promise((resolve) => {
      complete = resolve;
    });
  };
  const a = await mount(h(ServiceReader, { url: "/api/shared" }));
  const b = await mount(h(ServiceReader, { url: "/api/shared" }));
  assert.equal(calls, 1);
  await a.render(h("div"));
  assert.equal(signal.aborted, false);
  await act(async () => complete(Response.json({ source: "shared" })));
  assert.equal(b.container.textContent, "shared");
});

it("service-error-hidden-with-stale-data: refresh failure stays visible alongside last successful data", async () => {
  let calls = 0;
  globalThis.fetch = async () =>
    ++calls === 1
      ? Response.json({
          version: "fixture-version",
          routers: [{ name: "fixture-router", status: "enabled", entryPoints: [] }],
          services: [],
        })
      : Response.json({ message: "HTTP 401 fixture" }, { status: 401 });
  const view = await mount(
    withinConfirm(h(TraefikWidget, { config: { connectionId: "fixture" } })),
  );
  assert.ok(view.container.textContent.includes("fixture-version"));
  const refresh = view.container.querySelector('[aria-label="common.refresh"]');
  assert.ok(refresh);
  await act(async () => {
    refresh.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  assert.ok(view.container.textContent.includes("HTTP 401 fixture"));
  assert.ok(view.container.textContent.includes("fixture-version"));
});

it("crowdsec-bounded-render: large feeds mount only the first page and retain the total", async () => {
  globalThis.fetch = async () =>
    Response.json({
      decisions: Array.from({ length: 12000 }, (_, index) => ({
        id: index + 1,
        value: `fixture-address-${index}`,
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
    });
  const view = await mount(
    withinConfirm(h(CrowdsecWidget, { config: { connectionId: "fixture", showTitle: false } })),
  );
  assert.equal(view.container.querySelectorAll("li").length, 50);
  assert.ok(view.container.textContent.includes("fixture-address-0"));
  assert.equal(view.container.textContent.includes("fixture-address-50"), false);
  assert.ok(view.container.textContent.replace(/\s/g, "").includes("12000"));
});
