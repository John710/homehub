import { describe, expect, it } from "vitest";
import { assertUrlAllowed, SsrfError } from "@/lib/ssrf";

/** Все адреса в тестах — литералы, поэтому DNS не нужен. */
async function expectBlocked(url: string): Promise<void> {
  await expect(assertUrlAllowed(url)).rejects.toBeInstanceOf(SsrfError);
}

async function expectAllowed(url: string): Promise<void> {
  await expect(assertUrlAllowed(url)).resolves.toBeUndefined();
}

describe("assertUrlAllowed: схема", () => {
  it("пропускает http и https", async () => {
    await expectAllowed("http://93.184.216.34/");
    await expectAllowed("https://93.184.216.34/");
  });

  it("блокирует прочие схемы", async () => {
    await expectBlocked("ftp://93.184.216.34/");
    await expectBlocked("file:///etc/passwd");
  });

  it("блокирует не-URL", async () => {
    await expectBlocked("не-url");
  });
});

describe("assertUrlAllowed: IPv4", () => {
  it("блокирует loopback", async () => {
    await expectBlocked("http://127.0.0.1/");
    await expectBlocked("http://127.1.2.3/");
    await expectBlocked("http://0.0.0.0/");
  });

  it("блокирует link-local и cloud metadata", async () => {
    await expectBlocked("http://169.254.169.254/latest/meta-data/");
    await expectBlocked("http://169.254.1.1/");
  });

  it("блокирует приватные и CGNAT", async () => {
    await expectBlocked("http://10.1.2.3/");
    await expectBlocked("http://172.16.0.1/");
    await expectBlocked("http://172.31.255.254/");
    await expectBlocked("http://192.168.1.5/");
    await expectBlocked("http://100.64.0.1/");
  });

  it("пропускает публичные адреса", async () => {
    await expectAllowed("http://93.184.216.34/");
    await expectAllowed("http://172.32.0.1/"); // сразу за 172.16.0.0/12
  });
});

describe("assertUrlAllowed: ALLOWED_HOSTS", () => {
  it("разрешает адрес из подсети allowlist", async () => {
    await expectAllowed("http://192.168.50.7/");
  });

  it("не разрешает соседнюю подсеть", async () => {
    await expectBlocked("http://192.168.60.7/");
  });
});

describe("assertUrlAllowed: IPv6", () => {
  it("блокирует loopback (адрес приходит в скобках)", async () => {
    await expectBlocked("http://[::1]/");
    await expectBlocked("http://[::]/");
  });

  it("блокирует link-local", async () => {
    await expectBlocked("http://[fe80::1]/");
  });

  it("блокирует IPv4-mapped loopback", async () => {
    await expectBlocked("http://[::ffff:127.0.0.1]/");
  });

  it("блокирует 6to4 с loopback внутри", async () => {
    await expectBlocked("http://[2002:7f00:1::]/");
  });

  it("разрешает IPv4-mapped адрес из allowlist", async () => {
    await expectAllowed("http://[::ffff:192.168.50.7]/");
  });

  it("разрешает адрес из IPv6-подсети allowlist", async () => {
    await expectAllowed("http://[fd00::1]/");
  });

  it("не разрешает ULA вне подсети allowlist", async () => {
    await expectBlocked("http://[fc00::1]/");
  });

  it("пропускает публичный IPv6", async () => {
    await expectAllowed("http://[2606:4700:4700::1111]/");
  });
});
