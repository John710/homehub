import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeImmichAlbums,
  normalizeImmichAssetIds,
  normalizeImmichPeople,
} from "@/lib/immich";
import { normalizeOpenwrtBoard } from "@/lib/openwrt";
import {
  normalizeNodeName,
  normalizeNodeStatus,
  normalizeProxmoxResources,
  normalizeRrd,
  proxmoxAuthorization,
} from "@/lib/proxmox";
import { normalizeXuiInbounds, normalizeXuiStatus } from "@/lib/three-x-ui";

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
