import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitShoutrrrTargets } from "@/lib/notification-targets";
import {
  budgetLevel,
  certStage,
  certStageWorsened,
  daysUntil,
  describeUserAgent,
  type HaWatchEntity,
  haBatteryLevel,
  isHaBatteryLow,
  isHaCritical,
  isHaUnavailable,
  latchStep,
  loginFingerprint,
  parseDhcpLeases,
} from "@/lib/notify-rules";
import {
  isNotificationEnabled,
  isNotificationType,
  isValidShoutrrrTarget,
  NOTIFICATION_SOURCES,
  normalizeShoutrrrUrl,
  parseNotificationPrefs,
  resolveNotificationPrefs,
  shoutrrrTargetsValid,
  shoutrrrUrlProblem,
} from "@/lib/notify-types";
import { stateKey } from "@/lib/state-key";
import { detectShoutrrrProvider, SHOUTRRR_PROVIDERS } from "../src/lib/delivery-providers";

/**
 * The notification watchers' decision rules: thresholds, latches and the preferences
 * catalogue the profile switches are built from. Pure logic — the fetching stays in
 * lib/notify-sources.ts and is exercised by the watchers themselves.
 */

function entity(partial: Partial<HaWatchEntity>): HaWatchEntity {
  return {
    entityId: "sensor.room_battery",
    name: "Room battery",
    state: "50",
    domain: "sensor",
    deviceClass: null,
    attributes: {},
    ...partial,
  };
}

describe("notification prefs catalogue", () => {
  it("has unique types in known groups", () => {
    const types = NOTIFICATION_SOURCES.map((entry) => entry.type);
    assert.equal(new Set(types).size, types.length);
    assert.ok(isNotificationType("disk_full"));
    assert.equal(isNotificationType("test"), false);
  });

  it("defaults every switch on and honors an explicit off", () => {
    const resolved = resolveNotificationPrefs({});
    assert.equal(resolved.disk_full, true);
    const prefs = parseNotificationPrefs('{"disk_full":false,"image_update":true}');
    assert.equal(isNotificationEnabled(prefs, "disk_full"), false);
    assert.equal(isNotificationEnabled(prefs, "image_update"), true);
    assert.equal(isNotificationEnabled(prefs, "something_new"), true);
    assert.equal(isNotificationEnabled(prefs, "test"), true);
  });

  it("defaults the HA-unavailable scope to added-only and honors the all switch", () => {
    assert.equal(resolveNotificationPrefs({}).ha_unavailable_all, false);
    const prefs = parseNotificationPrefs('{"ha_unavailable_all":true}');
    assert.equal(resolveNotificationPrefs(prefs).ha_unavailable_all, true);
  });

  it("survives garbage in the stored JSON", () => {
    assert.deepEqual(parseNotificationPrefs("not json"), {});
    assert.deepEqual(parseNotificationPrefs(null), {});
    assert.deepEqual(parseNotificationPrefs("[1,2]"), {});
    assert.deepEqual(parseNotificationPrefs('{"disk_full":"yes"}'), {});
  });
});

describe("shoutrrr providers (as in FinApp)", () => {
  it("has unique provider keys with placeholders", () => {
    const keys = SHOUTRRR_PROVIDERS.map((provider) => provider.key);
    assert.equal(new Set(keys).size, keys.length);
    assert.ok(SHOUTRRR_PROVIDERS.every((provider) => provider.placeholder.length > 0));
  });

  it("detects the provider from the address, custom for plain webhooks", () => {
    assert.equal(detectShoutrrrProvider("gotify://host:8080/token"), "gotify");
    assert.equal(detectShoutrrrProvider("discord://token@id"), "discord");
    assert.equal(detectShoutrrrProvider("https://example.com/hook"), "custom");
    assert.equal(detectShoutrrrProvider("aBareTokenWithoutScheme"), "");
    assert.equal(detectShoutrrrProvider(""), "");
  });

  it("strips an accidental inner http scheme", () => {
    assert.equal(normalizeShoutrrrUrl("gotify://https://host/token"), "gotify://host/token");
    assert.equal(normalizeShoutrrrUrl("https://example.com/hook"), "https://example.com/hook");
  });

  it("requires the picked provider's prefix for every target", () => {
    assert.equal(shoutrrrUrlProblem("", "gotify://host/token"), "required");
    assert.equal(shoutrrrUrlProblem("gotify", "gotify://host:8080/token"), null);
    assert.equal(shoutrrrUrlProblem("gotify", "just-a-bare-token"), "invalidProvider");
    assert.equal(shoutrrrUrlProblem("gotify", "gotify://h/t, https://example.com/hook"), null);
    assert.equal(shoutrrrUrlProblem("custom", "https://example.com/hook"), null);
    assert.equal(shoutrrrUrlProblem("custom", "gotify://host/token"), "invalid");
    assert.equal(shoutrrrUrlProblem("gotify", ""), null);
  });

  it("accepts only scheme-carrying targets as deliverable addresses", () => {
    assert.equal(isValidShoutrrrTarget("gotify://host/token"), true);
    assert.equal(isValidShoutrrrTarget("https://example.com/hook"), true);
    assert.equal(isValidShoutrrrTarget("just-a-bare-token"), false);
    assert.equal(isValidShoutrrrTarget("gotify:host/token"), false);
  });

  it("keeps multi-chat Telegram parameters separate from multiple target URLs", () => {
    const telegram = "telegram://token@telegram?chats=@one,12345";
    assert.equal(shoutrrrTargetsValid(telegram), true);
    assert.deepEqual(splitShoutrrrTargets(`${telegram},https://example.com/hook`), [
      telegram,
      "https://example.com/hook",
    ]);
    assert.deepEqual(splitShoutrrrTargets(`${telegram}\nhttps://example.com/hook`), [
      telegram,
      "https://example.com/hook",
    ]);
  });
});

describe("latchStep", () => {
  it("fires once on the rising edge and re-arms when the condition clears", () => {
    assert.deepEqual(latchStep(false, true), { fire: true, alerted: true });
    assert.deepEqual(latchStep(true, true), { fire: false, alerted: true });
    assert.deepEqual(latchStep(true, false), { fire: false, alerted: false });
    assert.deepEqual(latchStep(false, false), { fire: false, alerted: false });
  });
});

describe("certStage", () => {
  it("stages by days left and only worsens upward", () => {
    assert.equal(certStage(30), "ok");
    assert.equal(certStage(14), "warn");
    assert.equal(certStage(3), "critical");
    assert.equal(certStage(0), "expired");
    assert.equal(certStage(null), "ok");
    assert.equal(certStageWorsened("warn", "critical"), true);
    assert.equal(certStageWorsened("critical", "warn"), false);
    assert.equal(certStageWorsened("warn", "warn"), false);
  });
});

describe("home assistant entity rules", () => {
  it("flags critical binary sensors only when tripped", () => {
    const leak = entity({
      domain: "binary_sensor",
      deviceClass: "moisture",
      state: "on",
    });
    assert.equal(isHaCritical(leak), true);
    assert.equal(isHaCritical({ ...leak, state: "off" }), false);
    assert.equal(isHaCritical({ ...leak, deviceClass: "opening" }), false);
  });

  it("reads the battery from the state or the attribute", () => {
    const sensor = entity({ deviceClass: "battery", state: "12" });
    assert.equal(haBatteryLevel(sensor), 12);
    assert.equal(isHaBatteryLow(sensor), true);
    const tracker = entity({
      domain: "device_tracker",
      state: "home",
      attributes: { battery_level: 9 },
    });
    assert.equal(haBatteryLevel(tracker), 9);
    assert.equal(isHaBatteryLow(entity({ deviceClass: "battery", state: "unknown" })), false);
    assert.equal(isHaBatteryLow(entity({ deviceClass: "battery", state: "80" })), false);
  });

  it("treats unavailable and unknown alike", () => {
    assert.equal(isHaUnavailable(entity({ state: "unavailable" })), true);
    assert.equal(isHaUnavailable(entity({ state: "unknown" })), true);
    assert.equal(isHaUnavailable(entity({ state: "21.5" })), false);
  });
});

describe("finapp budget and due-date rules", () => {
  it("crosses warn at 80 and over at 100", () => {
    assert.equal(budgetLevel(79.9), "ok");
    assert.equal(budgetLevel(80), "warn");
    assert.equal(budgetLevel(100), "over");
    assert.equal(budgetLevel(140), "over");
  });

  it("counts whole calendar days until a due date", () => {
    const now = new Date(2026, 11, 11, 18, 30);
    assert.equal(daysUntil("2026-12-11", now), 0);
    assert.equal(daysUntil("2026-12-12", now), 1);
    assert.equal(daysUntil("2026-12-20", now), 9);
    assert.equal(daysUntil("2026-12-10", now), -1);
    assert.equal(daysUntil("20.12.2026", now), null);
  });
});

describe("login fingerprints", () => {
  it("are stable for the same sign-in and differ across devices", () => {
    const ua = "Mozilla/5.0 Chrome/120 Windows";
    assert.equal(loginFingerprint("192.168.1.5", ua), loginFingerprint("192.168.1.5", ua));
    assert.notEqual(loginFingerprint("192.168.1.5", ua), loginFingerprint("192.168.1.6", ua));
    assert.match(describeUserAgent(ua), /Chrome/);
    assert.equal(describeUserAgent(""), "—");
  });
});

describe("parseDhcpLeases", () => {
  it("normalizes mac/hostname spellings and drops junk", () => {
    const leases = parseDhcpLeases([
      { mac: "AA:BB:CC:DD:EE:FF", ip: "192.168.1.50", hostname: "phone" },
      { mac: "aa:bb:cc:dd:ee:00", ip: "192.168.1.51", host: "laptop" },
      { ip: "192.168.1.52" },
      "junk",
    ]);
    assert.equal(leases.length, 2);
    assert.equal(leases[0].mac, "aa:bb:cc:dd:ee:ff");
    assert.equal(leases[1].hostname, "laptop");
  });

  it("reads the current generation's macaddr/ipaddr spelling", () => {
    const leases = parseDhcpLeases([
      {
        macaddr: "AA:BB:CC:DD:EE:11",
        ipaddr: "192.168.0.15",
        hostname: "router-tv",
        expires: 28020,
      },
    ]);
    assert.deepEqual(leases, [
      { mac: "aa:bb:cc:dd:ee:11", ip: "192.168.0.15", hostname: "router-tv" },
    ]);
  });
});

describe("stateKey", () => {
  it("bounds arbitrary notification keys without collisions or changing existing short keys", () => {
    assert.equal(stateKey("existing-key"), "existing-key");
    const a = `status:${"https://example.com/".repeat(30)}`;
    assert.ok(stateKey(a).length <= 191);
    assert.equal(stateKey(a), stateKey(a));
    assert.notEqual(stateKey(a), stateKey(`${a}other`));
  });
});
