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
