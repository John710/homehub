import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectContainerService, readContainerService } from "@/lib/container-service";
import { buildConfig, initialForm } from "@/lib/widget-form";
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
    assertConnectionCaptionTypes(["traefik", "crowdsec", "databasus", "zerobyte", "adguard"]);
  });

  it("speedtest config takes the tracker connection and the caption", () => {
    assertConnectionCaptionTypes(["speedtest"]);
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

/** Editor serialization must preserve visible intent across opening and saving a widget. */
describe("widget editor configuration", () => {
  it("keeps local and remote hosts in their selected order", () => {
    const form = initialForm("system", {
      connectionIds: ["", "remote-one", "remote-two"],
      metrics: ["cpu", "memory"],
      resources: "charts",
      showTitle: false,
    });
    const result = buildConfig("system", form);
    assert.deepEqual(result.connectionIds, ["", "remote-one", "remote-two"]);
    assert.equal(result.connectionId, "remote-one");
    assert.deepEqual(result.metrics, ["cpu", "memory"]);
    assert.equal(result.showTitle, false);
    assert.equal(result.resources, "charts");
  });

  it("preserves explicit and inherited link status choices without storing editor row IDs", () => {
    const form = initialForm("link", {
      view: "icons",
      showStatus: true,
      showTitle: false,
      links: [
        { url: "example.com", showStatus: false, group: "Tools" },
        { url: "https://example.org", showStatus: true },
        { url: "https://example.net" },
      ],
    });
    const result = buildConfig("link", form);
    assert.deepEqual(result.links, [
      {
        url: "https://example.com",
        title: undefined,
        icon: undefined,
        group: "Tools",
        showStatus: false,
      },
      {
        url: "https://example.org",
        title: undefined,
        icon: undefined,
        group: undefined,
        showStatus: true,
      },
      {
        url: "https://example.net",
        title: undefined,
        icon: undefined,
        group: undefined,
        showStatus: undefined,
      },
    ]);
    assert.equal(result.showTitle, false);
    assert.equal(result.showStatus, true);
  });

  it("opens a legacy single status URL as a row and keeps its label", () => {
    const form = initialForm("status", { url: "example.com", label: "Service", showTitle: false });
    const result = buildConfig("status", form);
    assert.deepEqual(result.items, [{ url: "https://example.com", label: "Service" }]);
    assert.equal(result.showTitle, false);
  });

  it("matches the real container image and round-trips the compact service selection", () => {
    assert.equal(detectContainerService("ghcr.io/immich-app/immich-server:v2"), "immich");
    assert.equal(
      detectContainerService("ghcr.io/immich-app/immich-machine-learning:v2"),
      undefined,
    );
    assert.equal(
      detectContainerService("ghcr.io/home-assistant/qemux86-64-homeassistant@sha256:abc"),
      "homeassistant",
    );
    assert.equal(detectContainerService("adguard/adguardhome:latest"), "adguard");
    assert.equal(detectContainerService("redis:8"), undefined);
    const service = { provider: "immich", connectionId: "immich-1", fields: ["photos", "storage"] };
    const form = initialForm("container", {
      connectionId: "docker-1",
      items: [{ id: "immich-server" }],
      service,
    });
    const parsed = validateWidgetConfig("container", buildConfig("container", form));
    assert.ok(parsed.ok);
    assert.deepEqual(readContainerService(parsed.config, "immich"), service);
    assert.equal(readContainerService(parsed.config, "adguard"), undefined);
    assert.equal(buildConfig("container", { ...form, mode: "grid" }).service, undefined);
  });

  it("limits Home Assistant to four entities and discards incompatible legacy widgets", () => {
    assert.equal(
      validateWidgetConfig("container", {
        service: {
          provider: "homeassistant",
          connectionId: "ha-1",
          entityIds: ["sensor.a", "sensor.b", "sensor.c", "sensor.d", "sensor.e"],
        },
      }).ok,
      false,
    );
    assert.equal(
      validateWidgetConfig("container", {
        service: { provider: "immich", connectionId: "immich-1", fields: ["photos", "ping"] },
      }).ok,
      false,
    );
    const legacy = {
      embeddedWidgets: [
        { type: "proxmox-info", config: { connectionId: "pve" } },
        { type: "immich", config: { connectionId: "immich-1" } },
        { type: "homeassistant-switch", config: { connectionId: "ha-1", entity: "switch.test" } },
      ],
    };
    assert.deepEqual(readContainerService(legacy, "immich"), {
      provider: "immich",
      connectionId: "immich-1",
    });
    assert.deepEqual(readContainerService(legacy, "homeassistant"), {
      provider: "homeassistant",
      connectionId: "ha-1",
      entityIds: ["switch.test"],
    });
    assert.equal(readContainerService(legacy, "traefik"), undefined);
  });

  it("round-trips separate check policies for each monitor", () => {
    const items = [
      { url: "https://a.example", label: "A", intervalMinutes: 5, retries: 2, paused: true },
      { url: "https://b.example", label: "B", intervalMinutes: 1, retries: 0 },
    ];
    const config = buildConfig("status", initialForm("status", { mode: "checks", items }));
    assert.deepEqual(config.items, items);
    assert.ok(validateWidgetConfig("status", config).ok);
    assert.equal(
      validateWidgetConfig("status", { items: [{ url: "https://a.example", retries: 4 }] }).ok,
      false,
    );
  });

  it("keeps Anchor references and never restores removed local note content", () => {
    const form = initialForm("note", {
      connectionId: "anchor-one",
      noteId: "note-one",
      title: "Note",
      text: "legacy local text",
      showTitle: false,
    });
    const result = buildConfig("note", form);
    assert.deepEqual(result, {
      connectionId: "anchor-one",
      noteId: "note-one",
      title: "Note",
      showTitle: false,
    });
  });

  it("keeps completed checklist items while discarding blank editor rows", () => {
    const form = initialForm("checklist", {
      items: [
        { text: "Done", done: true },
        { text: "Next", done: false },
      ],
    });
    const rows = JSON.parse(form.items);
    rows.push({ id: "blank", text: "   ", done: false });
    form.items = JSON.stringify(rows);
    assert.deepEqual(buildConfig("checklist", form).items, [
      { text: "Done", done: true },
      { text: "Next", done: false },
    ]);
  });
});
