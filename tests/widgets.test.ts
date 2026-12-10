import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateWidgetConfig } from "@/lib/widgets";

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
