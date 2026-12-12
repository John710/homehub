import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cityFromZone, validTimeZone, zonedTime } from "@/lib/time";

describe("cityFromZone", () => {
  it("takes the city from the IANA zone, underscores becoming spaces", () => {
    assert.equal(cityFromZone("Europe/Moscow"), "Moscow");
    assert.equal(cityFromZone("Asia/Vladivostok"), "Vladivostok");
    assert.equal(cityFromZone("America/New_York"), "New York");
    assert.equal(cityFromZone(undefined), "");
    assert.equal(cityFromZone(""), "");
  });
});

describe("validTimeZone", () => {
  it("accepts a known zone", () => {
    assert.equal(validTimeZone("Europe/Moscow"), "Europe/Moscow");
  });

  it("rejects an unknown zone", () => {
    assert.equal(validTimeZone("Nowhere/Test"), undefined);
    assert.equal(validTimeZone(undefined), undefined);
  });
});

describe("zonedTime", () => {
  it("returns in-range numbers and zone-dependent hours", () => {
    const date = new Date("2026-01-01T00:00:00Z");
    const t = zonedTime(date, "UTC");
    assert.equal(t.hour, 0);
    assert.equal(t.minute, 0);
    assert.equal(t.second, 0);
    assert.ok(t.hour >= 0 && t.hour < 24);
    assert.notEqual(t.hour, zonedTime(date, "Asia/Vladivostok").hour);
  });

  it("does not fail on an unknown zone", () => {
    const t = zonedTime(new Date("2026-01-01T00:00:00Z"), "Nowhere/Test");
    assert.ok(typeof t.hour === "number");
  });
});
