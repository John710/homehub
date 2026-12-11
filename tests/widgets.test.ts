import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defaultWidgetConfig,
  HOMEASSISTANT_WIDGET_TYPES,
  validateWidgetConfig,
  WIDGET_GROUPS,
  WIDGET_TYPES,
} from "@/lib/widgets";

/**
 * The config of the buttons ("link"), the standalone finapp blocks and the standalone Home
 * Assistant widgets: each takes the value the editor offers, and none accepts a stranger.
 */
describe("link widget config", () => {
  it("keeps the caption and the icons view", () => {
    const result = validateWidgetConfig("link", {
      title: "  Сервисы  ",
      view: "icons",
      links: [{ url: "https://example.com" }],
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.view, "icons");
    assert.equal(result.config.title, "Сервисы");
  });

  it("defaults the view to cards", () => {
    const result = validateWidgetConfig("link", { links: [{ url: "https://example.com" }] });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.view, "cards");
  });

  it("refuses a view nobody draws", () => {
    const result = validateWidgetConfig("link", {
      view: "carousel",
      links: [{ url: "https://example.com" }],
    });
    assert.equal(result.ok, false);
  });
});

describe("standalone home assistant widget config", () => {
  it("has one widget per arrangement, grouped under one picker card", () => {
    assert.deepEqual([...HOMEASSISTANT_WIDGET_TYPES].sort(), [
      "homeassistant-camera",
      "homeassistant-icons",
      "homeassistant-list",
      "homeassistant-sensor",
      "homeassistant-switch",
    ]);
    const group = WIDGET_GROUPS.find((g) => g.id === "homeassistant");
    assert.ok(group);
    assert.deepEqual([...group.types].sort(), [...HOMEASSISTANT_WIDGET_TYPES].sort());
  });

  it("takes the connection, the device(s) and the caption, with sensible defaults", () => {
    const sw = validateWidgetConfig("homeassistant-switch", {
      connectionId: "conn-1",
      entity: "cover.blinds",
      showTitle: false,
    });
    assert.equal(sw.ok, true);
    if (sw.ok) assert.equal(sw.config.entity, "cover.blinds");

    const sensor = validateWidgetConfig("homeassistant-sensor", { entity: "sensor.temp" });
    assert.equal(sensor.ok, true);
    if (sensor.ok) assert.equal(sensor.config.resources, "numbers");

    const list = validateWidgetConfig("homeassistant-list", {
      entities: ["light.kitchen", "sensor.temp"],
      resources: "charts",
    });
    assert.equal(list.ok, true);
    if (list.ok) assert.deepEqual(list.config.entities, ["light.kitchen", "sensor.temp"]);

    for (const type of HOMEASSISTANT_WIDGET_TYPES) {
      assert.equal(defaultWidgetConfig(type).connectionId, "", type);
      assert.equal(defaultWidgetConfig(type).showTitle, true, type);
    }
  });
});

describe("standalone finapp widget config", () => {
  const blockTypes = WIDGET_TYPES.filter((type) => type.startsWith("finapp-"));

  it("has a block widget for every summary block, plus the form", () => {
    assert.deepEqual([...blockTypes].sort(), [
      "finapp-accounts",
      "finapp-add",
      "finapp-balance",
      "finapp-budgets",
      "finapp-categories",
      "finapp-debts",
      "finapp-month",
      "finapp-upcoming",
    ]);
  });

  it("groups them under one picker card", () => {
    const group = WIDGET_GROUPS.find((g) => g.id === "finapp");
    assert.ok(group);
    assert.deepEqual([...group.types].sort(), [...blockTypes].sort());
  });

  it("takes the connection and the caption, and nothing else is required", () => {
    for (const type of blockTypes) {
      const result = validateWidgetConfig(type, {
        connectionId: "conn-1",
        title: "  Деньги  ",
        showTitle: false,
      });
      assert.equal(result.ok, true, type);
      if (!result.ok) continue;
      assert.equal(result.config.connectionId, "conn-1");
      assert.equal(result.config.title, "Деньги");
      assert.equal(result.config.showTitle, false);
      assert.equal(defaultWidgetConfig(type).connectionId, "");
    }
  });
});
