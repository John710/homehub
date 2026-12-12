import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeTrackerResults } from "@/lib/speedtest-tracker";

/** The Speedtest Tracker v1 result shapes the widget's client normalizes. */
describe("normalizeTrackerResults", () => {
  it("converts bytes/sec to Mbps and reads the server name from the Ookla payload", () => {
    const results = normalizeTrackerResults({
      data: [
        {
          id: 7,
          ping: 12.5,
          download: 125_000_000,
          upload: 62_500_000,
          status: "completed",
          created_at: "2026-12-12 08:56:32",
          data: { server: { name: "AdKyNet SAS" } },
        },
      ],
    });
    assert.equal(results.length, 1);
    assert.equal(results[0].id, 7);
    assert.equal(results[0].pingMs, 12.5);
    assert.equal(results[0].downMbps, 1000);
    assert.equal(results[0].upMbps, 500);
    assert.equal(results[0].serverName, "AdKyNet SAS");
    assert.equal(results[0].at, Date.parse("2026-12-12T08:56:32Z"));
  });

  it("falls back to bits fields and unwraps a single-object answer", () => {
    const results = normalizeTrackerResults({
      data: { id: 8, download_bits: 50_000_000, upload_bits: 25_000_000, status: "completed" },
    });
    assert.equal(results.length, 1);
    assert.equal(results[0].downMbps, 50);
    assert.equal(results[0].upMbps, 25);
    assert.equal(results[0].pingMs, null);
  });

  it("tolerates junk shapes as an empty list", () => {
    assert.deepEqual(normalizeTrackerResults({ nope: true }), []);
    assert.deepEqual(normalizeTrackerResults([{ noId: true }]), []);
  });
});

describe("smooth speed history", () => {
  it("keeps measured anchors and does not overshoot a sharp peak", async () => {
    const { smoothChartPath } = await import("@/lib/chart-path");
    const points = [
      { x: 0, y: 30 },
      { x: 50, y: 0 },
      { x: 100, y: 30 },
    ];
    const path = smoothChartPath(points);
    assert.match(path, /^M0\.000,30\.000 C/);
    assert.match(path, /50\.000,0\.000 C/);
    const segments = path.split(" C").slice(1);
    assert.equal(segments.length, 2);
    for (const segment of segments) {
      const numbers = segment.match(/-?\d+\.\d+/g)?.map(Number) ?? [];
      for (let index = 1; index < numbers.length; index += 2)
        assert.ok(numbers[index] >= 0 && numbers[index] <= 30);
    }
  });
  it("keeps constant data flat and handles short or invalid series", async () => {
    const { smoothChartPath } = await import("@/lib/chart-path");
    const path = smoothChartPath([
      { x: 0, y: 15 },
      { x: 50, y: 15 },
      { x: 100, y: 15 },
    ]);
    assert.ok(!path.includes("NaN"));
    assert.ok(
      path
        .split(/[MC ]+/)
        .filter(Boolean)
        .every((pair) => Number(pair.split(",")[1]) === 15),
    );
    assert.equal(smoothChartPath([]), "");
    assert.equal(
      smoothChartPath([
        { x: 0, y: 1 },
        { x: 1, y: 2 },
      ]),
      "M0.000,1.000 L1.000,2.000",
    );
    assert.equal(
      smoothChartPath([
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ]),
      "",
    );
  });
});
