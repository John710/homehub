import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseUptimeItems, uptimePercent } from "@/lib/uptime";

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
