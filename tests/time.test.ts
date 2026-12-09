import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cityFromZone, validTimeZone, zonedTime } from "@/lib/time";

describe("cityFromZone", () => {
  it("берёт город из IANA-зоны", () => {
    assert.equal(cityFromZone("Europe/Moscow"), "Moscow");
    assert.equal(cityFromZone("Asia/Vladivostok"), "Vladivostok");
  });

  it("заменяет подчёркивания пробелами", () => {
    assert.equal(cityFromZone("America/New_York"), "New York");
  });

  it("пустая зона → пустая строка", () => {
    assert.equal(cityFromZone(undefined), "");
    assert.equal(cityFromZone(""), "");
  });
});

describe("validTimeZone", () => {
  it("принимает известную зону", () => {
    assert.equal(validTimeZone("Europe/Moscow"), "Europe/Moscow");
  });

  it("отклоняет неизвестную зону", () => {
    assert.equal(validTimeZone("Nowhere/Test"), undefined);
    assert.equal(validTimeZone(undefined), undefined);
  });
});

describe("zonedTime", () => {
  it("возвращает числа в диапазоне", () => {
    const t = zonedTime(new Date("2026-01-01T00:00:00Z"), "UTC");
    assert.equal(t.hour, 0);
    assert.equal(t.minute, 0);
    assert.equal(t.second, 0);
    assert.ok(t.hour >= 0 && t.hour < 24);
  });

  it("некоторые зоны дают иной час", () => {
    const date = new Date("2026-01-01T00:00:00Z");
    const utc = zonedTime(date, "UTC").hour;
    const vladivostok = zonedTime(date, "Asia/Vladivostok").hour;
    assert.notEqual(utc, vladivostok);
  });

  it("не падает на неизвестной зоне", () => {
    const t = zonedTime(new Date("2026-01-01T00:00:00Z"), "Nowhere/Test");
    assert.ok(typeof t.hour === "number");
  });
});
