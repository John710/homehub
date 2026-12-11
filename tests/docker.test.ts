import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeStats, DockerLogDemuxer, demuxDockerLogs, normalizeContainer } from "@/lib/docker";

describe("normalizeContainer", () => {
  it("strips the slash from the name and maps ports", () => {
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

  it("does not fail without names and ports", () => {
    const c = normalizeContainer({ Id: "x" });
    assert.equal(c.name, "");
    assert.equal(c.state, "unknown");
    assert.deepEqual(c.ports, []);
  });
});

describe("computeStats", () => {
  it("computes CPU and memory", () => {
    const stats = computeStats({
      cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 2000, online_cpus: 2 },
      precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
      memory_stats: { usage: 50 * 1024 * 1024, limit: 100 * 1024 * 1024 },
    });
    assert.equal(stats.cpuPercent, 20);
    assert.equal(stats.memPercent, 50);
    assert.equal(stats.memUsed, 50 * 1024 * 1024);
  });

  it("returns zeros when there are no deltas", () => {
    const stats = computeStats({});
    assert.equal(stats.cpuPercent, 0);
    assert.equal(stats.memPercent, 0);
  });
});

describe("demuxDockerLogs", () => {
  function frame(type: number, text: string): Uint8Array {
    const payload = new TextEncoder().encode(text);
    const header = new Uint8Array(8);
    header[0] = type;
    header[7] = payload.length;
    const out = new Uint8Array(8 + payload.length);
    out.set(header, 0);
    out.set(payload, 8);
    return out;
  }

  it("strips the frame headers from a multiplexed stream", () => {
    const stream = new Uint8Array([...frame(1, "hello\n"), ...frame(2, "oops\n")]);
    assert.equal(demuxDockerLogs(stream), "hello\noops\n");
  });

  it("passes a plain (TTY) stream through untouched", () => {
    assert.equal(demuxDockerLogs(new TextEncoder().encode("plain log\n")), "plain log\n");
  });
});

describe("DockerLogDemuxer", () => {
  function frame(type: number, text: string): Uint8Array {
    const payload = new TextEncoder().encode(text);
    const header = new Uint8Array(8);
    header[0] = type;
    new DataView(header.buffer).setUint32(4, payload.length);
    const out = new Uint8Array(8 + payload.length);
    out.set(header, 0);
    out.set(payload, 8);
    return out;
  }

  it("reassembles frames split across chunks", () => {
    const demuxer = new DockerLogDemuxer();
    const stream = new Uint8Array([...frame(1, "hello "), ...frame(2, "world\n")]);
    const first = demuxer.push(stream.subarray(0, 10));
    const second = demuxer.push(stream.subarray(10));
    assert.equal(first + second + demuxer.flush(), "hello world\n");
  });

  it("passes plain text through as it arrives", () => {
    const demuxer = new DockerLogDemuxer();
    assert.equal(demuxer.push(new TextEncoder().encode("abc")), "abc");
    assert.equal(demuxer.push(new TextEncoder().encode("def")), "def");
    assert.equal(demuxer.flush(), "");
  });
});
