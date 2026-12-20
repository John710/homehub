/** Real React effects prove geocoding cancellation, stale response fencing and editor selection. */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, describe, it } from "node:test";
import { act } from "react";
import { h, mount } from "./dom-fixture.mjs";

const localeHook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next-intl" && context.parentURL?.endsWith("/location-fields.tsx")) {
      return {
        url: "data:text/javascript,export const useLocale=()=> 'ru'; export const useTranslations=()=>key=>key;",
        shortCircuit: true,
      };
    }
    return next(specifier, context);
  },
});
after(() => localeHook.deregister());
const { useCitySearch } = await import("@/lib/use-city-search");
const { ClockFields, WeatherFields } = await import("@/components/grid/location-fields");
let state;
function Harness({ locale = "ru", enabled = true, initialLabel = "" }) {
  state = useCitySearch(initialLabel, locale, enabled);
  return h("output", null, JSON.stringify(state.places));
}
const place = (name) => ({ name, region: "", country: "", lat: 10, lon: 20, timezone: "UTC" });
const response = (places) => new Response(JSON.stringify({ places }), { status: 200 });
const wait = () => new Promise((resolve) => setTimeout(resolve, 400));
async function query(value) {
  await act(async () => state.setQuery(value));
  await act(wait);
}
function pendingFetches() {
  const pending = [];
  globalThis.fetch = (url, options) =>
    new Promise((resolve) => pending.push({ url, options, resolve }));
  return pending;
}

describe("shared city search", () => {
  it("ignores a late response from an old query even when the transport ignores abort", async () => {
    const pending = pendingFetches();
    await mount(h(Harness));
    await query("London");
    await query("Paris");
    assert.equal(pending.length, 2);
    assert.equal(pending[0].options.signal.aborted, true);
    await act(async () => pending[1].resolve(response([place("Paris")])));
    assert.equal(state.places[0].name, "Paris");
    await act(async () => pending[0].resolve(response([place("London")])));
    assert.equal(state.places[0].name, "Paris");
    assert.equal(state.searching, false);
  });

  it("invalidates an in-flight response immediately when a query is cleared or chosen", async () => {
    const pending = pendingFetches();
    await mount(h(Harness));
    await query("London");
    await act(async () => state.setQuery(""));
    assert.equal(state.searching, false);
    await act(async () => pending[0].resolve(response([place("London")])));
    assert.deepEqual(state.places, []);
    await query("Paris");
    await act(async () => state.chooseLabel("Paris"));
    await act(async () => pending[1].resolve(response([place("Paris")])));
    await act(wait);
    assert.equal(pending.length, 2);
    assert.equal(state.query, "Paris");
    assert.deepEqual(state.places, []);
  });

  it("cancels on locale/source changes and unmount instead of updating an obsolete editor", async () => {
    const pending = pendingFetches();
    const mounted = await mount(h(Harness));
    await query("London");
    await mounted.render(h(Harness, { locale: "en" }));
    await act(wait);
    assert.match(pending[1].url, /lang=en/);
    assert.equal(pending[0].options.signal.aborted, true);
    await mounted.render(h(Harness, { locale: "en", enabled: false }));
    assert.equal(pending[1].options.signal.aborted, true);
    await act(async () => pending[1].resolve(response([place("late")])));
    assert.deepEqual(state.places, []);
    await mounted.render(h(Harness));
    await act(wait);
    assert.equal(pending.length, 3);
    await mounted.unmount();
    assert.equal(pending[2].options.signal.aborted, true);
    await act(async () => pending[2].resolve(response([place("unmounted")])));
  });

  it("does not search a saved city, rejects HTTP errors and filters malformed results", async () => {
    const pending = pendingFetches();
    await mount(h(Harness, { initialLabel: "Saved city" }));
    await act(wait);
    assert.equal(pending.length, 0);
    await query("Failure");
    await act(async () => pending[0].resolve(new Response("unavailable", { status: 502 })));
    assert.deepEqual(state.places, []);
    assert.equal(state.searching, false);
    await query("Valid");
    await act(async () =>
      pending[1].resolve(response([null, { name: "bad", lat: 999, lon: 0 }, place("Valid")])),
    );
    assert.deepEqual(
      state.places.map((item) => item.name),
      ["Valid"],
    );
  });

  it("accepts a semantic click on a clock suggestion without depending on mousedown", async () => {
    globalThis.fetch = async () => response([place("London")]);
    const writes = [];
    const mounted = await mount(
      h(ClockFields, {
        form: { place: "", tz: "UTC", view: "digital", format: "24", title: "", showTitle: "true" },
        set: (key, value) => writes.push([key, value]),
      }),
    );
    const input = Array.from(mounted.container.querySelectorAll("label"))
      .find((label) => label.textContent.includes("weather.city"))
      ?.querySelector("input");
    assert.ok(input);
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(
        input,
        "London",
      );
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    await act(wait);
    const suggestion = Array.from(mounted.container.querySelectorAll("button")).find((button) =>
      button.textContent.includes("London"),
    );
    assert.ok(suggestion);
    await act(async () => suggestion.click());
    assert.deepEqual(writes, [
      ["place", "London"],
      ["tz", "UTC"],
    ]);
  });
  it("clears weather entity loading and ignores old results after the connection is cleared", async () => {
    const pending = pendingFetches();
    const form = {
      source: "homeassistant",
      connectionId: "one",
      place: "",
      unit: "c",
      view: "large",
      title: "",
    };
    const props = {
      form,
      set: () => {},
      connections: [
        { id: "one", name: "Fixture", providerId: "homeassistant", baseUrl: "https://ha.example" },
      ],
    };
    const mounted = await mount(h(WeatherFields, props));
    assert.equal(pending.length, 1);
    assert.match(mounted.container.textContent, /common.loading/);
    await mounted.render(h(WeatherFields, { ...props, form: { ...form, connectionId: "" } }));
    assert.doesNotMatch(mounted.container.textContent, /common.loading/);
    assert.equal(pending[0].options.signal.aborted, true);
    await act(async () =>
      pending[0].resolve(
        new Response(
          JSON.stringify({
            entities: [{ entityId: "weather.old", name: "Old fixture", domain: "weather" }],
          }),
          { status: 200 },
        ),
      ),
    );
    assert.doesNotMatch(mounted.container.textContent, /Old fixture/);
  });
});
