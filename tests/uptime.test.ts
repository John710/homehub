import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyStatus, isUptimeMethod, parseUptimeItems, uptimePercent } from "@/lib/uptime";

describe("parseUptimeItems", () => {
  it("читает список адресов", () => {
    const items = parseUptimeItems({
      items: [{ url: "https://a.example", label: "A" }, { url: "https://b.example" }],
    });
    assert.deepEqual(items, [
      { url: "https://a.example", label: "A" },
      { url: "https://b.example", label: undefined },
    ]);
  });

  it("поддерживает старый формат одного адреса", () => {
    const items = parseUptimeItems({ url: "https://old.example", label: "Old" });
    assert.deepEqual(items, [{ url: "https://old.example", label: "Old" }]);
  });

  it("отбрасывает пустые адреса", () => {
    assert.deepEqual(parseUptimeItems({ items: [{ url: "  " }, { url: "https://ok" }] }), [
      { url: "https://ok", label: undefined },
    ]);
  });
});

describe("uptimePercent", () => {
  it("считает долю успешных проверок", () => {
    assert.equal(uptimePercent(4, 3), 75);
    assert.equal(uptimePercent(3, 3), 100);
    assert.equal(uptimePercent(3, 0), 0);
  });

  it("без данных возвращает 100", () => {
    assert.equal(uptimePercent(0, 0), 100);
  });
});

describe("classifyStatus", () => {
  it("2xx/3xx — зелёный", () => {
    assert.equal(classifyStatus(200), "up");
    assert.equal(classifyStatus(301), "up");
  });

  it("401/403 — жёлтый (нужен вход)", () => {
    assert.equal(classifyStatus(401), "warn");
    assert.equal(classifyStatus(403), "warn");
  });

  it("404/5xx и ошибка сети — красный", () => {
    assert.equal(classifyStatus(404), "down");
    assert.equal(classifyStatus(500), "down");
    assert.equal(classifyStatus(null), "down");
  });

  it("явно ожидаемый статус считается зелёным", () => {
    assert.equal(classifyStatus(500, 500), "up");
    assert.equal(classifyStatus(401, 401), "up");
  });
});

describe("isUptimeMethod", () => {
  it("принимает известные методы", () => {
    assert.equal(isUptimeMethod("POST"), true);
    assert.equal(isUptimeMethod("OPTIONS"), true);
  });

  it("отклоняет неизвестные", () => {
    assert.equal(isUptimeMethod("TRACE"), false);
    assert.equal(isUptimeMethod(undefined), false);
  });
});
