import assert from "node:assert/strict";
import http from "node:http";
import { describe, it } from "node:test";
import { notificationGateway } from "@/lib/notification-gateway";
import { assertUrlAllowed, SsrfError } from "@/lib/ssrf";

/** All addresses in the tests are literals, so DNS is not needed. */
function expectBlocked(url: string): Promise<void> {
  return assert.rejects(assertUrlAllowed(url), SsrfError, url);
}

async function expectAllowed(url: string): Promise<void> {
  await assertUrlAllowed(url);
}

describe("assertUrlAllowed: scheme", () => {
  it("allows http and https", async () => {
    await expectAllowed("http://93.184.216.34/");
    await expectAllowed("https://93.184.216.34/");
  });

  it("blocks other schemes", async () => {
    await expectBlocked("ftp://93.184.216.34/");
    await expectBlocked("file:///etc/passwd");
  });

  it("blocks non-URLs", async () => {
    await expectBlocked("не-url");
  });
});

describe("assertUrlAllowed: IPv4", () => {
  it("blocks loopback", async () => {
    await expectBlocked("http://127.0.0.1/");
    await expectBlocked("http://127.1.2.3/");
    await expectBlocked("http://0.0.0.0/");
  });

  it("blocks link-local and cloud metadata", async () => {
    await expectBlocked("http://169.254.169.254/latest/meta-data/");
    await expectBlocked("http://169.254.1.1/");
  });

  it("blocks private and CGNAT", async () => {
    await expectBlocked("http://10.1.2.3/");
    await expectBlocked("http://172.16.0.1/");
    await expectBlocked("http://172.31.255.254/");
    await expectBlocked("http://192.168.1.5/");
    await expectBlocked("http://100.64.0.1/");
  });

  it("allows public addresses", async () => {
    await expectAllowed("http://93.184.216.34/");
    await expectAllowed("http://172.32.0.1/"); // immediately after 172.16.0.0/12
  });
});

describe("assertUrlAllowed: ALLOWED_HOSTS", () => {
  it("allows an address from an allowlist subnet", async () => {
    await expectAllowed("http://192.168.50.7/");
  });

  it("does not allow a neighboring subnet", async () => {
    await expectBlocked("http://192.168.60.7/");
  });
});

describe("assertUrlAllowed: IPv6", () => {
  it("blocks loopback, link-local, mapped/6to4 loopback and foreign ULA", async () => {
    for (const url of [
      "http://[::1]/",
      "http://[::]/",
      "http://[fe80::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://[2002:7f00:1::]/",
      "http://[fc00::1]/",
    ]) {
      await expectBlocked(url);
    }
  });

  it("allows public IPv6 and allowlisted mapped/subnet addresses", async () => {
    await expectAllowed("http://[2606:4700:4700::1111]/");
    await expectAllowed("http://[::ffff:192.168.50.7]/");
    await expectAllowed("http://[fd00::1]/");
  });
});

describe("notification gateway tunnel", () => {
  it("blocks loopback and metadata before opening a tunnel", async () => {
    const gateway = await notificationGateway();
    try {
      for (const target of ["127.0.0.1:9", "169.254.169.254:80", "[::1]:9"]) {
        const status = await new Promise<number>((resolve, reject) => {
          const request = http.request(`http://${gateway.address}`, {
            method: "CONNECT",
            path: target,
            headers: { "Proxy-Authorization": `Bearer ${gateway.token}` },
          });
          request.on("connect", (response, socket) => {
            socket.destroy();
            resolve(response.statusCode ?? 0);
          });
          request.on("error", reject);
          request.end();
        });
        assert.equal(status, 403);
      }
    } finally {
      await gateway.close();
    }
  });
});
