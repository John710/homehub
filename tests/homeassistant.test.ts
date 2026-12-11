import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isHaCameraDomain,
  isHaControlService,
  isHaPickableDomain,
  sanitizeHaServiceData,
} from "@/lib/homeassistant";

/**
 * The Home Assistant service allowlist: every control domain may be called with its own services
 * only, and the data that goes with a call is whitelisted and clamped before it is forwarded.
 */
describe("home assistant service allowlist", () => {
  it("allows each control domain its own services", () => {
    assert.equal(isHaControlService("climate", "set_temperature"), true);
    assert.equal(isHaControlService("cover", "set_cover_position"), true);
    assert.equal(isHaControlService("media_player", "volume_set"), true);
    assert.equal(isHaControlService("lock", "unlock"), true);
    assert.equal(isHaControlService("vacuum", "return_to_base"), true);
    assert.equal(isHaControlService("light", "toggle"), true);
    assert.equal(isHaControlService("fan", "set_preset_mode"), true);
    assert.equal(isHaControlService("climate", "set_fan_mode"), true);
  });

  it("refuses services outside the domain, and unknown domains", () => {
    assert.equal(isHaControlService("climate", "toggle"), false);
    assert.equal(isHaControlService("light", "set_temperature"), false);
    assert.equal(isHaControlService("camera", "turn_on"), false);
    assert.equal(isHaControlService("sensor", "turn_on"), false);
  });

  it("keeps the general picker free of cameras (they have their own widget)", () => {
    assert.equal(isHaPickableDomain("cover"), true);
    assert.equal(isHaPickableDomain("sensor"), true);
    assert.equal(isHaPickableDomain("camera"), false);
    assert.equal(isHaCameraDomain("camera"), true);
    assert.equal(isHaCameraDomain("sensor"), false);
  });
});

describe("sanitizeHaServiceData", () => {
  it("keeps known keys with the right types and drops the rest", () => {
    assert.deepEqual(
      sanitizeHaServiceData({
        temperature: 23.5,
        option: "eco",
        is_volume_muted: true,
        entity_id: "climate.living",
        evil: "x",
        brightness_pct: "50",
      }),
      { temperature: 23.5, option: "eco", is_volume_muted: true },
    );
  });

  it("clamps numeric values to their range", () => {
    assert.deepEqual(
      sanitizeHaServiceData({ volume_level: 2, position: -5, brightness_pct: 120 }),
      {
        volume_level: 1,
        position: 0,
        brightness_pct: 100,
      },
    );
  });

  it("returns nothing for a non-object", () => {
    assert.deepEqual(sanitizeHaServiceData(null), {});
    assert.deepEqual(sanitizeHaServiceData([1, 2]), {});
    assert.deepEqual(sanitizeHaServiceData("set_temperature"), {});
  });
});
