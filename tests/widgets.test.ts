import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defaultWidgetConfig,
  HOMEASSISTANT_WIDGET_TYPES,
  validateWidgetConfig,
  WIDGET_GROUPS,
  WIDGET_TYPES,
  type WidgetType,
} from "@/lib/widgets";

/** The shared picker-group assertion every widget family repeats. */
function assertGroupedFamily(groupId: string, expectedTypes: readonly string[]) {
  const group = WIDGET_GROUPS.find((g) => g.id === groupId);
  assert.ok(group, groupId);
  assert.deepEqual([...group.types].sort(), [...expectedTypes].sort());
}

/** A connection+caption widget type: accepts a trimmed caption, defaults to no connection. */
function assertConnectionCaptionTypes(types: readonly WidgetType[]) {
  for (const type of types) {
    const result = validateWidgetConfig(type, { connectionId: "conn-1", title: "  Панель  " });
    assert.equal(result.ok, true, type);
    if (result.ok) assert.equal(result.config.title, "Панель", type);
    assert.equal(defaultWidgetConfig(type).connectionId, "", type);
    assert.equal(defaultWidgetConfig(type).showTitle, true, type);
  }
}

/**
 * The config of the buttons ("link"), the standalone finapp blocks and the standalone Home
 * Assistant widgets: each takes the value the editor offers, and none accepts a stranger.
 */
describe("link widget config", () => {
  it("keeps the caption and the icons view", () => {
    const result = validateWidgetConfig("link", {
      title: "  Сервисы  ",
      view: "icons",
      links: [{ url: "https://example.com" }],
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.view, "icons");
    assert.equal(result.config.title, "Сервисы");
  });

  it("defaults the view to cards", () => {
    const result = validateWidgetConfig("link", { links: [{ url: "https://example.com" }] });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.view, "cards");
  });

  it("refuses a view nobody draws", () => {
    const result = validateWidgetConfig("link", {
      view: "carousel",
      links: [{ url: "https://example.com" }],
    });
    assert.equal(result.ok, false);
  });
});

describe("standalone home assistant widget config", () => {
  it("has one widget per arrangement, grouped under one picker card", () => {
    assert.deepEqual([...HOMEASSISTANT_WIDGET_TYPES].sort(), [
      "homeassistant-camera",
      "homeassistant-icons",
      "homeassistant-list",
      "homeassistant-sensor",
      "homeassistant-switch",
    ]);
    assertGroupedFamily("homeassistant", HOMEASSISTANT_WIDGET_TYPES);
  });

  it("takes the connection, the device(s) and the caption, with sensible defaults", () => {
    const sw = validateWidgetConfig("homeassistant-switch", {
      connectionId: "conn-1",
      entity: "cover.blinds",
      showTitle: false,
    });
    assert.equal(sw.ok, true);
    if (sw.ok) assert.equal(sw.config.entity, "cover.blinds");

    const sensor = validateWidgetConfig("homeassistant-sensor", { entity: "sensor.temp" });
    assert.equal(sensor.ok, true);
    if (sensor.ok) assert.equal(sensor.config.resources, "numbers");

    const list = validateWidgetConfig("homeassistant-list", {
      entities: ["light.kitchen", "sensor.temp"],
      resources: "charts",
    });
    assert.equal(list.ok, true);
    if (list.ok) assert.deepEqual(list.config.entities, ["light.kitchen", "sensor.temp"]);

    for (const type of HOMEASSISTANT_WIDGET_TYPES) {
      assert.equal(defaultWidgetConfig(type).connectionId, "", type);
      assert.equal(defaultWidgetConfig(type).showTitle, true, type);
    }
  });
});

describe("standalone finapp widget config", () => {
  const blockTypes = WIDGET_TYPES.filter((type) => type.startsWith("finapp-"));

  it("has a block widget for every summary block, grouped under one picker card", () => {
    assert.deepEqual([...blockTypes].sort(), [
      "finapp-accounts",
      "finapp-add",
      "finapp-balance",
      "finapp-budgets",
      "finapp-categories",
      "finapp-debts",
      "finapp-month",
      "finapp-upcoming",
    ]);
    assertGroupedFamily("finapp", blockTypes);
  });

  it("takes the connection and the caption, and nothing else is required", () => {
    for (const type of blockTypes) {
      const result = validateWidgetConfig(type, {
        connectionId: "conn-1",
        title: "  Деньги  ",
        showTitle: false,
      });
      assert.equal(result.ok, true, type);
      if (!result.ok) continue;
      assert.equal(result.config.connectionId, "conn-1");
      assert.equal(result.config.title, "Деньги");
      assert.equal(result.config.showTitle, false);
      assert.equal(defaultWidgetConfig(type).connectionId, "");
    }
  });
});

describe("infra widget configs (proxmox, openwrt, 3x-ui, immich)", () => {
  it("takes the connection and the caption, with the guests/inbounds switches defaulting on", () => {
    assertConnectionCaptionTypes(["proxmox", "openwrt", "3x-ui"]);
    assert.equal(defaultWidgetConfig("proxmox").showGuests, true);
    assert.equal(defaultWidgetConfig("3x-ui").showInbounds, true);
  });

  it("forkop drives the router's selector group on the Clash port by default", () => {
    const result = validateWidgetConfig("forkop", { connectionId: "conn-1" });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.config.clashPort, 9090);
      assert.equal(result.config.group, "StressKVN-out");
    }
    const defaults = defaultWidgetConfig("forkop");
    assert.equal(defaults.connectionId, "");
    assert.equal(defaults.clashPort, 9090);
    assert.equal(validateWidgetConfig("forkop", { clashPort: 70000 }).ok, false);
  });

  it("groups 3x-ui and openwrt+forkop under single picker cards", () => {
    assertGroupedFamily("three-x-ui", ["3x-ui", "3x-ui-stats"]);
    assertGroupedFamily("openwrt-devices", ["openwrt", "forkop"]);
    const stats = validateWidgetConfig("3x-ui-stats", { connectionId: "conn-1" });
    assert.equal(stats.ok, true);
    assert.equal(defaultWidgetConfig("3x-ui-stats").showTitle, true);
  });

  it("groups the whole proxmox family under one picker card", () => {
    assertGroupedFamily("proxmox-group", [
      "proxmox",
      "proxmox-node",
      "proxmox-guest",
      "proxmox-storage",
      "proxmox-tasks",
      "proxmox-backups",
      "proxmox-info",
      "proxmox-rrd",
      "proxmox-replication",
      "proxmox-ha",
      "proxmox-network",
    ]);
    const guest = validateWidgetConfig("proxmox-guest", {
      connectionId: "conn-1",
      node: "pve",
      vmid: "101",
      guestKind: "lxc",
    });
    assert.equal(guest.ok, true);
    if (guest.ok) assert.equal(guest.config.guestKind, "lxc");
    const rrd = defaultWidgetConfig("proxmox-rrd");
    assert.equal(rrd.targetKind, "node");
    assert.equal(rrd.timeframe, "day");
    assert.equal(validateWidgetConfig("proxmox-rrd", { timeframe: "year" }).ok, false);
  });

  it("service widgets (traefik, crowdsec, databasus, zerobyte) take a connection", () => {
    assertConnectionCaptionTypes(["traefik", "crowdsec", "databasus", "zerobyte"]);
  });

  it("speedtest config keeps its history and interval", () => {
    const speed = validateWidgetConfig("speedtest", {
      lastResult: { pingMs: 12, downMbps: 300.5, upMbps: 120.25, provider: "cloudflare", at: 1 },
    });
    assert.equal(speed.ok, true);
    assert.equal(validateWidgetConfig("speedtest", { lastResult: { at: "soon" } }).ok, false);
    const scheduled = validateWidgetConfig("speedtest", {
      intervalMinutes: 60,
      results: [{ pingMs: 12, downMbps: 300.5, upMbps: null, at: 1 }],
    });
    assert.equal(scheduled.ok, true);
    assert.equal(validateWidgetConfig("speedtest", { intervalMinutes: -1 }).ok, false);
    assert.equal(validateWidgetConfig("speedtest", { results: [{ at: "soon" }] }).ok, false);
  });

  it("immich rotates through an album or a person every few minutes by default", () => {
    const result = validateWidgetConfig("immich", {
      connectionId: "conn-9",
      sourceKind: "person",
      sourceId: "person-1",
      rotateMinutes: 10,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.config.sourceKind, "person");
      assert.equal(result.config.sourceId, "person-1");
      assert.equal(result.config.rotateMinutes, 10);
    }
    const defaults = defaultWidgetConfig("immich");
    assert.equal(defaults.sourceKind, "album");
    assert.equal(defaults.rotateMinutes, 5);
    assert.equal(validateWidgetConfig("immich", { sourceKind: "dog" }).ok, false);
    assert.equal(validateWidgetConfig("immich", { rotateMinutes: -1 }).ok, false);
  });
});
