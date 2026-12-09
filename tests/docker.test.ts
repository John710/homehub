import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeStats, normalizeContainer } from "@/lib/docker";

describe("normalizeContainer", () => {
  it("убирает слэш из имени и раскладывает порты", () => {
    const c = normalizeContainer({
      Id: "abc",
      Names: ["/nextcloud"],
      Image: "nextcloud:latest",
      State: "running",
      Status: "Up 2 hours",
      Created: 1,
      Labels: { "com.docker.compose.project": "cloud" },
      Ports: [{ PrivatePort: 80, PublicPort: 8080, Type: "tcp", IP: "0.0.0.0" }],
    });
    assert.equal(c.name, "nextcloud");
    assert.equal(c.image, "nextcloud:latest");
    assert.equal(c.state, "running");
    assert.deepEqual(c.ports, [{ privatePort: 80, publicPort: 8080, type: "tcp", ip: "0.0.0.0" }]);
  });

  it("не падает без имён и портов", () => {
    const c = normalizeContainer({ Id: "x" });
    assert.equal(c.name, "");
    assert.equal(c.state, "unknown");
    assert.deepEqual(c.ports, []);
  });
});

describe("computeStats", () => {
  it("считает CPU и память", () => {
    const stats = computeStats({
      cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 2000, online_cpus: 2 },
      precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
      memory_stats: { usage: 50 * 1024 * 1024, limit: 100 * 1024 * 1024 },
    });
    assert.equal(stats.cpuPercent, 20);
    assert.equal(stats.memPercent, 50);
    assert.equal(stats.memUsed, 50 * 1024 * 1024);
  });

  it("возвращает нули при отсутствии дельт", () => {
    const stats = computeStats({});
    assert.equal(stats.cpuPercent, 0);
    assert.equal(stats.memPercent, 0);
  });
});
