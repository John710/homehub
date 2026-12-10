import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
  it("blocks loopback (the address arrives in brackets)", async () => {
    await expectBlocked("http://[::1]/");
    await expectBlocked("http://[::]/");
  });

  it("blocks link-local", async () => {
    await expectBlocked("http://[fe80::1]/");
  });

  it("blocks IPv4-mapped loopback", async () => {
    await expectBlocked("http://[::ffff:127.0.0.1]/");
  });

  it("blocks 6to4 with loopback inside", async () => {
    await expectBlocked("http://[2002:7f00:1::]/");
  });

  it("allows an IPv4-mapped address from the allowlist", async () => {
    await expectAllowed("http://[::ffff:192.168.50.7]/");
  });

  it("allows an address from an IPv6 allowlist subnet", async () => {
    await expectAllowed("http://[fd00::1]/");
  });

  it("does not allow a ULA outside the allowlist subnet", async () => {
    await expectBlocked("http://[fc00::1]/");
  });

  it("allows a public IPv6", async () => {
    await expectAllowed("http://[2606:4700:4700::1111]/");
  });
});
