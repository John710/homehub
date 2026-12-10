import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cityFromZone, validTimeZone, zonedTime } from "@/lib/time";

describe("cityFromZone", () => {
  it("takes the city from the IANA zone", () => {
    assert.equal(cityFromZone("Europe/Moscow"), "Moscow");
    assert.equal(cityFromZone("Asia/Vladivostok"), "Vladivostok");
  });

  it("replaces underscores with spaces", () => {
    assert.equal(cityFromZone("America/New_York"), "New York");
  });

  it("empty zone → empty string", () => {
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
  it("returns numbers in range", () => {
    const t = zonedTime(new Date("2026-01-01T00:00:00Z"), "UTC");
    assert.equal(t.hour, 0);
    assert.equal(t.minute, 0);
    assert.equal(t.second, 0);
    assert.ok(t.hour >= 0 && t.hour < 24);
  });

  it("some zones give a different hour", () => {
    const date = new Date("2026-01-01T00:00:00Z");
    const utc = zonedTime(date, "UTC").hour;
    const vladivostok = zonedTime(date, "Asia/Vladivostok").hour;
    assert.notEqual(utc, vladivostok);
  });

  it("does not fail on an unknown zone", () => {
    const t = zonedTime(new Date("2026-01-01T00:00:00Z"), "Nowhere/Test");
    assert.ok(typeof t.hour === "number");
  });
});
