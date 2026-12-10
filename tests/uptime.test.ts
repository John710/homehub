import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyStatus, isUptimeMethod, parseUptimeItems, uptimePercent } from "@/lib/uptime";

describe("parseUptimeItems", () => {
  it("reads the list of addresses", () => {
    const items = parseUptimeItems({
      items: [{ url: "https://a.example", label: "A" }, { url: "https://b.example" }],
    });
    assert.deepEqual(items, [
      { url: "https://a.example", label: "A" },
      { url: "https://b.example", label: undefined },
    ]);
  });

  it("supports the old single-address format", () => {
    const items = parseUptimeItems({ url: "https://old.example", label: "Old" });
    assert.deepEqual(items, [{ url: "https://old.example", label: "Old" }]);
  });

  it("drops empty addresses", () => {
    assert.deepEqual(parseUptimeItems({ items: [{ url: "  " }, { url: "https://ok" }] }), [
      { url: "https://ok", label: undefined },
    ]);
  });
});

describe("uptimePercent", () => {
  it("computes the share of successful checks", () => {
    assert.equal(uptimePercent(4, 3), 75);
    assert.equal(uptimePercent(3, 3), 100);
    assert.equal(uptimePercent(3, 0), 0);
  });

  it("returns 100 without data", () => {
    assert.equal(uptimePercent(0, 0), 100);
  });
});

describe("classifyStatus", () => {
  it("2xx/3xx is green", () => {
    assert.equal(classifyStatus(200), "up");
    assert.equal(classifyStatus(301), "up");
  });

  it("401/403 is yellow (sign-in needed)", () => {
    assert.equal(classifyStatus(401), "warn");
    assert.equal(classifyStatus(403), "warn");
  });

  it("404/5xx and a network error are red", () => {
    assert.equal(classifyStatus(404), "down");
    assert.equal(classifyStatus(500), "down");
    assert.equal(classifyStatus(null), "down");
  });

  it("an explicitly expected status counts as green", () => {
    assert.equal(classifyStatus(500, 500), "up");
    assert.equal(classifyStatus(401, 401), "up");
  });
});

describe("isUptimeMethod", () => {
  it("accepts known methods", () => {
    assert.equal(isUptimeMethod("POST"), true);
    assert.equal(isUptimeMethod("OPTIONS"), true);
  });

  it("rejects unknown ones", () => {
    assert.equal(isUptimeMethod("TRACE"), false);
    assert.equal(isUptimeMethod(undefined), false);
  });
});
