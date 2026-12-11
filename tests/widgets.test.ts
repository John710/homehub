import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defaultWidgetConfig,
  validateWidgetConfig,
  WIDGET_GROUPS,
  WIDGET_TYPES,
} from "@/lib/widgets";

/**
 * The config of the two widgets that grew a third arrangement: the buttons ("link") and the Home
 * Assistant entities. Both take the value the editor offers, and neither accepts a stranger.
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

describe("home assistant widget config", () => {
  it("takes the icons mode", () => {
    const result = validateWidgetConfig("homeassistant", {
      entities: ["light.kitchen"],
      mode: "icons",
      title: "Свет",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.mode, "icons");
  });

  it("defaults the mode to single", () => {
    const result = validateWidgetConfig("homeassistant", { entities: ["light.kitchen"] });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.mode, "single");
  });
});

describe("standalone finapp widget config", () => {
  const blockTypes = WIDGET_TYPES.filter((type) => type.startsWith("finapp-"));

  it("has a block widget for every summary block, plus the form", () => {
    assert.deepEqual([...blockTypes].sort(), [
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
    assert.equal(WIDGET_GROUPS.length, 1);
    assert.equal(WIDGET_GROUPS[0].id, "finapp");
    assert.deepEqual([...WIDGET_GROUPS[0].types].sort(), [...blockTypes].sort());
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
