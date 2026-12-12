/** Provider selection and history metadata stay independent of any public server's availability. */
import assert from "node:assert/strict";
import { it } from "node:test";
import { speedSelectionSchema } from "@/lib/speedtest-config";
import { speedHistoryForSelection, speedResultsOf } from "@/lib/speedtest-history";
import { normalizeSpeedServers } from "@/lib/speedtest-providers";

it("validates custom backends and rejects credentials, queries and non-HTTP protocols", () => {
  assert.ok(
    speedSelectionSchema.safeParse({
      provider: "librespeed",
      serverId: "custom",
      serverUrl: "https://speed.example.com/backend/",
    }).success,
  );
  for (const serverUrl of [
    "",
    "file:///etc/passwd",
    "https://user:pass@example.com/",
    "https://example.com/?token=key",
  ])
    assert.equal(
      speedSelectionSchema.safeParse({ provider: "librespeed", serverId: "custom", serverUrl })
        .success,
      false,
    );
});

it("normalizes public nodes without allowing endpoints on another origin", () => {
  const entries = [
    {
      id: 1,
      name: "Node one",
      server: "https://speed.example.com/backend",
      dlURL: "garbage.php",
      ulURL: "empty.php",
      pingURL: "empty.php",
    },
    {
      id: 2,
      name: "Bad",
      server: "https://example.com",
      dlURL: "https://other.example.com/download",
    },
  ];
  const servers = normalizeSpeedServers(entries);
  assert.equal(servers.length, 1);
  assert.equal(servers[0].downloadUrl, "https://speed.example.com/backend/garbage.php");
});

it("preserves node metadata while keeping histories and averages scoped to one actual node", () => {
  const point = { pingMs: 1, downMbps: 2, upMbps: 3, at: 1 };
  const history = speedResultsOf({
    results: [
      point,
      {
        ...point,
        at: 2,
        provider: "librespeed",
        serverId: "1",
        serverName: "First",
        serverUrl: "https://one.example.com/",
      },
      {
        ...point,
        at: 3,
        provider: "librespeed",
        serverId: "2",
        serverName: "Second",
        serverUrl: "https://two.example.com/",
      },
    ],
  });
  assert.equal(history[1].serverName, "First");
  assert.deepEqual(
    speedHistoryForSelection(history, { provider: "cloudflare" }).map((p) => p.at),
    [1],
  );
  assert.deepEqual(
    speedHistoryForSelection(history, { provider: "librespeed", serverId: "1" }).map((p) => p.at),
    [2],
  );
  assert.deepEqual(
    speedHistoryForSelection(history, { provider: "librespeed", serverId: "auto" }).map(
      (p) => p.at,
    ),
    [3],
  );
});

it("reads stored history newest-last and falls back to the legacy lastResult", () => {
  const results = speedResultsOf({
    results: [
      { pingMs: 10, downMbps: 300, upMbps: null, at: 100 },
      { pingMs: null, downMbps: 250.5, upMbps: 90, at: 200 },
      { at: "soon" },
    ],
  });
  assert.equal(results.length, 2);
  assert.equal(results[1].downMbps, 250.5);
  assert.deepEqual(
    speedResultsOf({ lastResult: { pingMs: 5, downMbps: 100, upMbps: 50, at: 42 } }),
    [{ pingMs: 5, downMbps: 100, upMbps: 50, at: 42 }],
  );
  assert.deepEqual(speedResultsOf({}), []);
});
