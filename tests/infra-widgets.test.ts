import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeAdguardQueryLog,
  normalizeAdguardStats,
  normalizeAdguardStatus,
} from "@/lib/adguard";
import { normalizeAnchorNote, normalizeAnchorNotes, textToDelta } from "@/lib/anchor";
import { createSaveQueue } from "@/lib/anchor-drafts";
import {
  buildCrowdsecSecret,
  decisionIpOf,
  normalizeCrowdsecDecisions,
  parseCrowdsecSecret,
  parseGoDurationMs,
} from "@/lib/crowdsec";
import { normalizeDatabases, normalizeLogicalBackups, normalizeWorkspaces } from "@/lib/databasus";
import {
  normalizeImmichAlbums,
  normalizeImmichAssetIds,
  normalizeImmichPeople,
  normalizeImmichStatistics,
} from "@/lib/immich";
import { normalizeOpenwrtBoard } from "@/lib/openwrt";
import {
  normalizeGuestName,
  normalizeGuestStatus,
  normalizeNodeName,
  normalizeNodeStatus,
  normalizeProxmoxResources,
  normalizeRrd,
  proxmoxAuthorization,
} from "@/lib/proxmox";
import { normalizeXuiInbounds, normalizeXuiStatus } from "@/lib/three-x-ui";
import { normalizeTraefikRouters, normalizeTraefikServices } from "@/lib/traefik";
import {
  latestSnapshotSize,
  normalizeBackups,
  normalizeRepositories,
  zerobyteAuthHeaders,
} from "@/lib/zerobyte";

/**
 * The normalizers behind the infra widgets: foreign panel shapes are coerced to the
 * widget's own, so a broken or differently-shaped answer degrades to empty, not to junk.
 */

describe("normalizeProxmoxResources", () => {
  it("keeps nodes, guests and storages, drops malformed rows", () => {
    const out = normalizeProxmoxResources([
      { type: "node", id: "node/pve", name: "pve", status: "online", cpu: 0.1 },
      {
        type: "vm",
        id: "qemu/101",
        name: "ha",
        node: "pve",
        status: "running",
        mem: 5,
        maxmem: 10,
      },
      { type: "storage", id: "local", name: "local" },
      "junk",
      null,
    ]);
    assert.equal(out.length, 3);
    assert.equal(out[0].kind, "node");
    assert.equal(out[1].name, "ha");
    assert.equal(out[1].mem, 5);
    assert.equal(out[2].kind, "storage");
    assert.deepEqual(normalizeProxmoxResources({ data: [] }), []);
    assert.deepEqual(normalizeProxmoxResources(undefined), []);
  });

  it("maps qemu guests to vm and strips the node/ prefix from node names", () => {
    const out = normalizeProxmoxResources([
      { type: "qemu", id: "qemu/100", name: "openwrt", node: "pve", status: "running" },
      { type: "node", id: "node/pve", node: "pve", status: "online" },
    ]);
    assert.equal(out.length, 2);
    assert.equal(out[0].kind, "vm");
    assert.equal(out[1].kind, "node");
    assert.equal(out[1].name, "pve");
  });

  it("adds the PVEAPIToken= prefix when the paste lacks it", () => {
    assert.equal(
      proxmoxAuthorization("PVEAPIToken=root@pam!homehub=secret"),
      "PVEAPIToken=root@pam!homehub=secret",
    );
    assert.equal(
      proxmoxAuthorization("root@pam!homehub=secret"),
      "PVEAPIToken=root@pam!homehub=secret",
    );
    assert.equal(proxmoxAuthorization("bare-secret-uuid"), "bare-secret-uuid");
    assert.equal(
      proxmoxAuthorization("bare-secret-uuid", "root@pam!homehub"),
      "PVEAPIToken=root@pam!homehub=bare-secret-uuid",
    );
    assert.equal(
      proxmoxAuthorization("bare-secret-uuid", "homehub"),
      "PVEAPIToken=root@pam!homehub=bare-secret-uuid",
    );
  });

  it("strips the node/ prefix older configs stored", () => {
    assert.equal(normalizeNodeName("node/pve"), "pve");
    assert.equal(normalizeNodeName("pve"), "pve");
  });

  it("keeps storage rows with their content and usage", () => {
    const out = normalizeProxmoxResources([
      {
        type: "storage",
        id: "storage/local-lvm",
        storage: "local-lvm",
        node: "pve",
        status: "available",
        content: "images,rootdir",
        used: 50,
        total: 100,
      },
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, "storage");
    assert.equal(out[0].name, "local-lvm");
    assert.equal(out[0].content, "images,rootdir");
  });

  it("normalizes node status (fraction cpu, string loadavg)", () => {
    const status = normalizeNodeStatus({
      cpu: 0.25,
      memory: { used: 400, total: 1000 },
      swap: { used: 10, total: 100 },
      loadavg: ["0.50", "0.40", "0.30"],
      uptime: 90061,
      rootfs: { used: 8, total: 10 },
    });
    assert.equal(status.cpuPercent, 25);
    assert.equal(status.memUsed, 400);
    assert.equal(status.load1, 0.5);
    assert.equal(status.uptime, 90061);
    assert.equal(status.rootTotal, 10);
  });

  it("downsamples RRD and computes percents", () => {
    const raw = Array.from({ length: 120 }, (_, i) => ({
      time: 1700000000 + i * 300,
      cpu: 0.5,
      mem: 500,
      maxmem: 1000,
      netin: 100 * i,
      netout: 50 * i,
      diskread: 10,
      diskwrite: 20,
    }));
    const points = normalizeRrd(raw, 60);
    assert.equal(points.length, 60);
    assert.equal(points[0].cpuPercent, 50);
    assert.equal(points[0].memPercent, 50);
    assert.equal(points[0].netTotal, 0);
  });
});

describe("service normalizers (traefik, crowdsec, databasus, zerobyte)", () => {
  it("preserves providers and reads tls/health from traefik representations", () => {
    const routers = normalizeTraefikRouters([
      {
        name: "api@docker",
        status: "enabled",
        entryPoints: ["websecure"],
        service: "api@docker",
        tls: { certResolver: "le" },
      },
      { name: "old@file", status: "disabled", entryPoints: [], service: "old@file" },
    ]);
    assert.equal(routers[0].name, "api@docker");
    assert.equal(routers[0].tls, true);
    assert.equal(routers[1].tls, false);
    // traefik-provider-collision: provider-qualified names must remain distinct.
    const collision = normalizeTraefikRouters([
      { name: "same@docker", status: "enabled" },
      { name: "same@file", status: "disabled" },
    ]);
    assert.equal(new Set(collision.map((router) => router.name)).size, 2);
    const services = normalizeTraefikServices([
      {
        name: "api@docker",
        status: "enabled",
        // Traefik spells the values upper-case ("UP"/"DOWN") — the regression that showed 0/30.
        serverStatus: { "10.0.0.1:8080": "UP", "10.0.0.2:8080": "DOWN" },
      },
    ]);
    assert.deepEqual(services, [
      { name: "api@docker", status: "enabled", serversUp: 1, serversTotal: 2 },
    ]);
  });

  it("reads crowdsec stream decisions with their ids", () => {
    const out = normalizeCrowdsecDecisions({
      new: [
        { id: 42, value: "1.2.3.4", scope: "Ip", type: "ban", origin: "CAPI", duration: "22h" },
        {
          value: "example.com",
          scope: "Country",
          type: "captcha",
          origin: "crowdsec",
          duration: "1h",
        },
      ],
      deleted: [],
    });
    assert.equal(out.length, 2);
    assert.equal(out[0].id, 42);
    assert.equal(out[1].id, 0);
    assert.equal(out[0].value, "1.2.3.4");
    assert.equal(out[1].type, "captcha");
    assert.equal(out[0].durationMs, 22 * 3_600_000);
    assert.equal(out[0].expiresAt, null);
  });

  it("parses Go durations into milliseconds for the live countdown", () => {
    assert.equal(parseGoDurationMs("22h20m11.123s"), 22 * 3_600_000 + 20 * 60_000 + 11_123);
    assert.equal(parseGoDurationMs("1m0s"), 60_000);
    assert.equal(parseGoDurationMs("500ms"), 500);
    assert.equal(parseGoDurationMs(""), null);
    assert.equal(parseGoDurationMs("soon"), null);
  });

  it("parses the crowdsec secret (key, or key|machine:password for unban)", () => {
    assert.deepEqual(parseCrowdsecSecret("bkey"), {
      apiKey: "bkey",
      machineId: "",
      machinePassword: "",
    });
    assert.deepEqual(parseCrowdsecSecret("bkey|homehub:s3cret:with:colons"), {
      apiKey: "bkey",
      machineId: "homehub",
      machinePassword: "s3cret:with:colons",
    });
    assert.equal(decisionIpOf("1.2.3.4"), "1.2.3.4");
    assert.equal(decisionIpOf("1.2.3.0/24"), "1.2.3.0");
    assert.equal(buildCrowdsecSecret("bkey", "homehub", "pw"), "bkey|homehub:pw");
    assert.equal(buildCrowdsecSecret("bkey|old:oldpw", "homehub", "pw"), "bkey|homehub:pw");
    assert.equal(buildCrowdsecSecret("bkey", "", ""), "bkey");
    // crowdsec-password-delimiter: the password delimiter is data, not a second machine.
    assert.equal(
      parseCrowdsecSecret(buildCrowdsecSecret("key", "machine", "pass|suffix")).machinePassword,
      "pass|suffix",
    );
  });

  it("reads databasus workspaces, databases and backups newest first", () => {
    assert.deepEqual(normalizeWorkspaces({ items: [{ id: "w1", name: "main" }] }), [
      { id: "w1", name: "main" },
    ]);
    assert.deepEqual(normalizeDatabases({ items: [{ id: "d1", name: "prod" }] }), [
      { id: "d1", name: "prod" },
    ]);
    assert.deepEqual(normalizeDatabases([{ id: "d1", name: "prod" }]), [
      { id: "d1", name: "prod" },
    ]);
    const backups = normalizeLogicalBackups([
      {
        id: "b1",
        databaseId: "d1",
        status: "COMPLETED",
        sizeMb: 12.5,
        durationMs: 100,
        verificationStatus: "VERIFIED_SUCCESSFUL",
        createdAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "b2",
        databaseId: "d1",
        status: "FAILED",
        sizeMb: 0,
        durationMs: 5,
        verificationStatus: "NOT_VERIFIED",
        createdAt: "2026-12-02T00:00:00Z",
        failMessage: "boom",
      },
    ]);
    assert.equal(backups[0].id, "b2");
    assert.equal(backups[1].status, "COMPLETED");
    // The same backup listed twice must collapse to one.
    const deduped = normalizeLogicalBackups([
      {
        id: "b1",
        databaseId: "d1",
        status: "COMPLETED",
        sizeMb: 1,
        durationMs: 1,
        verificationStatus: "OK",
        createdAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "b1",
        databaseId: "d1",
        status: "COMPLETED",
        sizeMb: 1,
        durationMs: 1,
        verificationStatus: "OK",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ]);
    assert.equal(deduped.length, 1);
  });

  it("reads zerobyte repositories and backup schedules (the API v1 shapes)", () => {
    assert.deepEqual(
      normalizeRepositories([
        { id: "r1", shortId: "sr1", name: "main", type: "s3", status: "ready", lastError: null },
      ]),
      [
        {
          id: "r1",
          shortId: "sr1",
          name: "main",
          backend: "s3",
          status: "ready",
          lastError: "",
        },
      ],
    );
    // Schedules: lastBackupAt is epoch ms upstream and becomes an ISO string.
    const schedules = normalizeBackups([
      {
        id: 7,
        shortId: "s7",
        name: "Nightly",
        repositoryId: "r1",
        enabled: true,
        cronExpression: "0 3 * * *",
        lastBackupAt: Date.parse("2026-12-02T03:00:00Z"),
        lastBackupStatus: "error",
        lastBackupError: "boom",
        nextBackupAt: Date.parse("2026-12-03T03:00:00Z"),
        repository: { id: "r1", name: "main" },
      },
    ]);
    assert.equal(schedules[0].id, "s7");
    assert.equal(schedules[0].name, "Nightly");
    assert.equal(schedules[0].status, "error");
    assert.equal(schedules[0].createdAt, "2026-12-02T03:00:00.000Z");
    assert.equal(schedules[0].error, "boom");
    assert.equal(schedules[0].enabled, true);
    // The legacy generic shape still reads.
    const legacy = normalizeBackups([
      { id: "s1", repositoryId: "r1", status: "completed", createdAt: "2026-12-01T00:00:00Z" },
    ]);
    assert.equal(legacy[0].repositoryId, "r1");
    assert.equal(legacy[0].status, "completed");
    assert.equal(schedules[0].sizeBytes, null);
  });

  it("reads the newest snapshot size for the zerobyte cards", () => {
    assert.equal(
      latestSnapshotSize([
        { short_id: "a", time: 1000, size: 2048 },
        { short_id: "b", time: 3000, size: 4096 },
        { short_id: "c", time: 2000, size: 3072 },
      ]),
      4096,
    );
    assert.equal(
      latestSnapshotSize([
        { time: "2026-12-02T00:00:00Z", summary: { total_bytes_processed: 99 } },
      ]),
      99,
    );
    assert.equal(latestSnapshotSize([]), null);
    assert.equal(latestSnapshotSize({ nope: true }), null);
  });

  it("sends a zb_ secret as the x-api-key header and a cookie pair as the cookie", () => {
    assert.deepEqual(zerobyteAuthHeaders("zb_abc123"), { "x-api-key": "zb_abc123" });
    assert.deepEqual(zerobyteAuthHeaders("zerobyte.session_token=xyz"), {
      cookie: "zerobyte.session_token=xyz",
    });
    assert.match(zerobyteAuthHeaders("barevalue").cookie, /^zerobyte\.session_token=barevalue;/);
  });
});

describe("normalizeGuestStatus name", () => {
  it("reads the guest name from VM status and LXC config shapes", () => {
    assert.equal(normalizeGuestName({ name: "Immich" }), "Immich");
    assert.equal(normalizeGuestName({ hostname: "pihole" }), "pihole");
    assert.equal(normalizeGuestName({}), "");
    assert.equal(normalizeGuestStatus({ name: "Immich", status: "running" }).name, "Immich");
  });
});

describe("adguard normalizers", () => {
  it("reads protection status and aggregate stats", () => {
    assert.deepEqual(normalizeAdguardStatus({ version: "v0.107.0", protection_enabled: true }), {
      version: "v0.107.0",
      protectionEnabled: true,
    });
    assert.deepEqual(normalizeAdguardStatus({ version: "v0.107.0" }), {
      version: "v0.107.0",
      protectionEnabled: false,
    });
    assert.deepEqual(
      normalizeAdguardStats({
        num_dns_queries: 1000,
        num_blocked_filtering: 250,
        avg_processing_time: 0.0123,
      }),
      { queries: 1000, blocked: 250, blockedPercent: 25, avgMs: 12 },
    );
    assert.deepEqual(normalizeAdguardStats({}), {
      queries: 0,
      blocked: 0,
      blockedPercent: 0,
      avgMs: null,
    });
  });

  it("keeps the whole querylog newest first, categorized by reason", () => {
    const queries = normalizeAdguardQueryLog({
      data: [
        {
          question: { name: "ads.example.com" },
          client: "192.168.1.50",
          time: "2026-12-12T10:00:00Z",
          reason: "FilteredBlackList",
          answer: [{ value: "0.0.0.0" }],
          upstream: "https://dns.example/dns-query",
        },
        {
          question: { name: "ok.example.com" },
          client: "192.168.1.51",
          time: "2026-12-12T11:00:00Z",
          reason: "NotFiltered",
        },
        {
          question: { name: "white.example.com" },
          client: "192.168.1.53",
          time: "2026-12-12T11:30:00Z",
          reason: "NotFilteredWhiteList",
        },
        {
          question: { name: "tracker.example.net" },
          client: "192.168.1.52",
          time: "2026-12-12T12:00:00Z",
          reason: "FilteredBlockedService",
        },
        {
          question: { name: "rewritten.example.org" },
          client: "192.168.1.54",
          time: "2026-12-12T12:30:00Z",
          reason: "RewrittenHost",
        },
      ],
    });
    assert.equal(queries.length, 5);
    assert.deepEqual(
      queries.map((q) => q.category),
      ["rewritten", "blocked", "allowed", "plain", "blocked"],
    );
    assert.equal(queries[0].domain, "rewritten.example.org");
    assert.equal(queries[4].domain, "ads.example.com");
    assert.equal(queries[4].client, "192.168.1.50");
    assert.equal(queries[4].at, Date.parse("2026-12-12T10:00:00Z"));
    assert.equal(queries[4].answer, "0.0.0.0");
    assert.equal(queries[4].upstream, "https://dns.example/dns-query");
  });
});

describe("anchor normalizers", () => {
  it("reads note payloads and lists, tolerating junk", () => {
    assert.deepEqual(
      normalizeAnchorNote({
        id: "n1",
        title: "Shopping",
        background: "pattern_groceries",
        content: '{"ops":[{"insert":"milk\\n"}]}',
        updatedAt: "2026-12-12T10:00:00Z",
        createdAt: "2026-12-12T09:00:00Z",
      }),
      {
        id: "n1",
        title: "Shopping",
        background: "pattern_groceries",
        content: '{"ops":[{"insert":"milk\\n"}]}',
        updatedAt: "2026-12-12T10:00:00Z",
        createdAt: "2026-12-12T09:00:00Z",
      },
    );
    assert.equal(
      normalizeAnchorNote({ id: "n2", background: "url(example)" })?.background,
      undefined,
    );
    assert.equal(normalizeAnchorNote({ title: "no id" }), null);
    assert.deepEqual(
      normalizeAnchorNotes({ notes: [{ id: "a" }, { nope: true }] }).map((n) => n.id),
      ["a"],
    );
    assert.deepEqual(
      normalizeAnchorNotes([{ id: "b", title: "B" }]).map((n) => n.title),
      ["B"],
    );
  });

  it("builds a one-paragraph Quill delta from plain text", () => {
    assert.equal(
      textToDelta("milk\nbread"),
      JSON.stringify({ ops: [{ insert: "milk\nbread\n" }] }),
    );
    assert.equal(textToDelta(""), JSON.stringify({ ops: [{ insert: "\n" }] }));
    assert.equal(textToDelta("trailing\n\n"), JSON.stringify({ ops: [{ insert: "trailing\n" }] }));
  });
});

describe("normalizeOpenwrtBoard", () => {
  it("reads hostname/model from board and uptime from info", () => {
    const board = normalizeOpenwrtBoard(
      { hostname: "router", model: "NanoPi R4S" },
      { uptime: 3661 },
    );
    assert.equal(board.hostname, "router");
    assert.equal(board.model, "NanoPi R4S");
    assert.equal(board.uptime, 3661);
    assert.equal(normalizeOpenwrtBoard(null, null).hostname, "");
  });
});

describe("normalizeXuiInbounds", () => {
  it("reads the full inbound shape (older panels)", () => {
    const out = normalizeXuiInbounds([
      {
        id: 3,
        remark: "Main",
        protocol: "vless",
        port: 443,
        enable: true,
        up: 100,
        down: 200,
        totalGB: 0,
      },
    ]);
    assert.equal(out[0].remark, "Main");
    assert.equal(out[0].enable, true);
    assert.equal(out[0].up, 100);
    assert.equal(out[0].total, 0);
  });

  it("reads the lightweight projection with absent counters as null", () => {
    const out = normalizeXuiInbounds([
      { id: 1, remark: "My Inbound", tag: "inbound-1", protocol: "vless", port: 443 },
    ]);
    assert.equal(out[0].enable, null);
    assert.equal(out[0].up, null);
    assert.equal(out[0].remark, "My Inbound");
  });
});

describe("normalizeXuiStatus", () => {
  it("reads nested sections and a fraction cpu", () => {
    const status = normalizeXuiStatus({
      cpu: { percent: 0.25 },
      memory: { current: 500, total: 1000 },
      disk: { current: 9, total: 10 },
      xray: { state: "running", version: "25.1" },
      uptime: 42,
      netIO: { up: 111, down: 222 },
      netTraffic: { sent: 58185689843, recv: 55881961710 },
      tcpCount: 171,
      udpCount: 14,
    });
    assert.equal(status.cpuPercent, 25);
    assert.equal(status.memUsed, 500);
    assert.equal(status.diskTotal, 10);
    assert.equal(status.xrayState, "running");
    assert.equal(status.netDown, 222);
    assert.equal(status.totalSent, 58185689843);
    assert.equal(status.totalReceived, 55881961710);
    assert.equal(status.tcpCount, 171);
    assert.equal(status.udpCount, 14);
  });

  it("tolerates a flat/foreign shape as all-null", () => {
    const status = normalizeXuiStatus({ whatever: true });
    assert.equal(status.cpuPercent, null);
    assert.equal(status.xrayState, null);
  });
});

describe("immich normalizers", () => {
  it("reads only server-wide Immich totals, including legacy storage units", () => {
    assert.deepEqual(
      normalizeImmichStatistics({
        usageByUser: [{ userName: "private" }, { userName: "private" }],
        photos: 17,
        videos: 0,
        usage: 1024,
      }),
      { users: 2, photos: 17, videos: 0, storage: 1024 },
    );
    assert.deepEqual(normalizeImmichStatistics({ usage: "9 GiB" }), {
      users: null,
      photos: null,
      videos: null,
      storage: "9 GiB",
    });
  });
  it("reads albums and people answer shapes", () => {
    assert.deepEqual(
      normalizeImmichAlbums([{ id: "a1", albumName: "Trip" }, { albumName: "No id" }]),
      [{ id: "a1", name: "Trip" }],
    );
    assert.deepEqual(normalizeImmichPeople({ people: [{ id: "p1", name: "Ann" }] }), [
      { id: "p1", name: "Ann" },
    ]);
  });

  it("collects asset ids from every search shape, deduped", () => {
    assert.deepEqual(
      normalizeImmichAssetIds({ assets: { items: [{ id: "x" }, { id: "x" }, { id: "y" }] } }),
      ["x", "y"],
    );
    assert.deepEqual(normalizeImmichAssetIds({ assets: [{ id: "a" }] }), ["a"]);
    assert.deepEqual(normalizeImmichAssetIds([{ id: "b" }]), ["b"]);
    assert.deepEqual(normalizeImmichAssetIds(null), []);
  });
});

describe("Anchor autosave queue", () => {
  it("serializes writes and saves the latest edit made while a write is pending", async () => {
    const writes: string[] = [];
    const releases: Array<() => void> = [];
    const queue = createSaveQueue("initial", async (content) => {
      writes.push(content);
      await new Promise<void>((resolve) => releases.push(resolve));
    });
    queue.update("first");
    const first = queue.flush();
    queue.update("second");
    assert.equal(queue.flush(), first);
    assert.deepEqual(writes, ["first"]);
    releases.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(writes, ["first", "second"]);
    releases.shift()?.();
    assert.equal(await first, true);
    assert.equal(queue.dirty, false);
  });
  it("keeps a failed draft and retries its most recent content", async () => {
    let fail = true;
    const writes: string[] = [];
    const queue = createSaveQueue("initial", async (content) => {
      writes.push(content);
      if (fail) throw new Error("offline");
    });
    queue.update("draft");
    assert.equal(await queue.flush(), false);
    assert.equal(queue.content, "draft");
    assert.equal(queue.dirty, true);
    assert.match(queue.error?.message ?? "", /offline/);
    queue.update("new draft");
    fail = false;
    assert.equal(await queue.flush(), true);
    assert.deepEqual(writes, ["draft", "new draft"]);
    assert.equal(queue.error, null);
  });
  it("does not leave an already resolved flush cached when no save was necessary", async () => {
    const writes: string[] = [];
    const queue = createSaveQueue("initial", async (content) => {
      writes.push(content);
    });
    assert.equal(await queue.flush(), true);
    queue.update("later");
    assert.equal(await queue.flush(), true);
    assert.deepEqual(writes, ["later"]);
  });
});
