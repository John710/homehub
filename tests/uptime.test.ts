import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyStatus, isUptimeMethod, parseUptimeItems, uptimePercent } from "@/lib/uptime";

describe("parseUptimeItems", () => {
  it("uses the first label for repeated addresses sharing one history", () => {
    assert.deepEqual(
      parseUptimeItems({
        items: [
          { url: " https://a.example ", label: " First " },
          { url: "https://a.example", label: "Second" },
          { url: "https://b.example" },
        ],
      }),
      [
        { url: "https://a.example", label: "First" },
        { url: "https://b.example", label: undefined },
      ],
    );
  });

  it("keeps bounded settings for each address and ignores invalid legacy values", () => {
    assert.deepEqual(
      parseUptimeItems({
        items: [
          { url: "https://a.example", intervalMinutes: 5, retries: 2, paused: true },
          { url: "https://b.example", intervalMinutes: 0, retries: 4, paused: "true" },
        ],
      }),
      [
        {
          url: "https://a.example",
          intervalMinutes: 5,
          retries: 2,
          paused: true,
          label: undefined,
        },
        { url: "https://b.example", label: undefined },
      ],
    );
  });

  it("reads list and legacy single-address formats, dropping empty addresses", () => {
    assert.deepEqual(
      parseUptimeItems({
        items: [{ url: "https://a.example", label: "A" }, { url: "https://b.example" }],
      }),
      [
        { url: "https://a.example", label: "A" },
        { url: "https://b.example", label: undefined },
      ],
    );
    assert.deepEqual(parseUptimeItems({ url: "https://old.example", label: "Old" }), [
      { url: "https://old.example", label: "Old" },
    ]);
    assert.deepEqual(parseUptimeItems({ items: [{ url: "  " }, { url: "https://ok" }] }), [
      { url: "https://ok", label: undefined },
    ]);
  });
});

describe("uptimePercent", () => {
  it("computes the share of successful checks (100 without data)", () => {
    assert.equal(uptimePercent(4, 3), 75);
    assert.equal(uptimePercent(3, 3), 100);
    assert.equal(uptimePercent(3, 0), 0);
    assert.equal(uptimePercent(0, 0), 100);
  });
});

describe("classifyStatus", () => {
  it("2xx/3xx green, 401/403 yellow, others and network errors red", () => {
    assert.equal(classifyStatus(200), "up");
    assert.equal(classifyStatus(301), "up");
    assert.equal(classifyStatus(401), "warn");
    assert.equal(classifyStatus(403), "warn");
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
  it("accepts known methods and rejects unknown ones", () => {
    assert.equal(isUptimeMethod("POST"), true);
    assert.equal(isUptimeMethod("OPTIONS"), true);
    assert.equal(isUptimeMethod("TRACE"), false);
    assert.equal(isUptimeMethod(undefined), false);
  });
});
