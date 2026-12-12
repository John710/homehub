import assert from "node:assert/strict";
import dnsCallback from "node:dns";
import dns from "node:dns/promises";
import net from "node:net";
import { afterEach, describe, it, mock } from "node:test";
import { Agent, type Dispatcher, MockAgent } from "undici";
import { HttpError, httpRequest, httpStream } from "@/lib/http";
import { SsrfError } from "@/lib/ssrf";

/**
 * Verifies that the SSRF gate sits before the request itself: a forbidden address
 * is rejected before any network access.
 */
describe("httpRequest: SSRF check before the request", () => {
  it("blocks a rebound streaming destination at connect time before opening a socket", async () => {
    let connections = 0;
    const server = net.createServer((socket) => {
      connections++;
      socket.destroy();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as net.AddressInfo).port;
    const preliminary = mock.method(dns, "lookup", async () => [
      { address: "93.184.216.34", family: 4 },
    ]);
    const connection = mock.method(
      dnsCallback,
      "lookup",
      (
        _host: string,
        _options: dnsCallback.LookupOptions,
        callback: (
          error: NodeJS.ErrnoException | null,
          addresses: dnsCallback.LookupAddress[],
        ) => void,
      ) => callback(null, [{ address: "127.0.0.1", family: 4 }]),
    );
    try {
      await assert.rejects(
        httpStream(`http://rebind.example.com:${port}/logs`),
        (error: unknown) =>
          error instanceof SsrfError ||
          (error instanceof Error && error.cause instanceof SsrfError),
      );
      assert.equal(connections, 0);
    } finally {
      preliminary.mock.restore();
      connection.mock.restore();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  it("does not go to loopback", async () => {
    await assert.rejects(httpRequest("http://127.0.0.1:9/"), SsrfError);
  });

  it("does not go to cloud metadata", async () => {
    await assert.rejects(httpRequest("http://169.254.169.254/latest/meta-data/"), SsrfError);
  });

  it("does not go over a forbidden scheme", async () => {
    await assert.rejects(httpRequest("file:///etc/passwd"), SsrfError);
  });
});

describe("httpRequest: redirect credentials", () => {
  afterEach(() => mock.restoreAll());

  function intercept() {
    mock.method(dns, "lookup", async () => [{ address: "93.184.216.34", family: 4 }]);
    const agent = new MockAgent();
    agent.disableNetConnect();
    mock.method(
      Agent.prototype,
      "dispatch",
      (options: Dispatcher.DispatchOptions, handler: Dispatcher.DispatchHandler) =>
        agent.get(String(options.origin)).dispatch(options, handler),
    );
    return agent;
  }

  it("normalizes a connection failure while reading the response body", async () => {
    const agent = intercept();
    agent.get("https://body.example.com").intercept({ path: "/" }).reply(200, "payload");
    mock.method(ReadableStreamDefaultReader.prototype, "read", async () => {
      throw new Error("simulated body disconnect");
    });
    try {
      await assert.rejects(
        httpRequest("https://body.example.com/"),
        (error: unknown) => error instanceof HttpError && error.status === 502,
      );
    } finally {
      await agent.close();
    }
  });

  it("keeps credentials on same-origin redirects", async () => {
    const agent = intercept();
    agent
      .get("https://source.example.com")
      .intercept({ path: "/start" })
      .reply(302, "", { headers: { location: "/end" } });
    agent
      .get("https://source.example.com")
      .intercept({
        path: "/end",
        headers: { authorization: "Bearer secret", "x-custom-secret": "key" },
      })
      .reply(200, "ok");
    try {
      assert.equal(
        (
          await httpRequest("https://source.example.com/start", {
            headers: { Authorization: "Bearer secret", "X-Custom-Secret": "key" },
          })
        ).text,
        "ok",
      );
      agent.assertNoPendingInterceptors();
    } finally {
      await agent.close();
    }
  });

  it("does not restore credentials on a subsequent 303 redirect", async () => {
    const agent = intercept();
    agent
      .get("https://source.example.com")
      .intercept({ path: "/start" })
      .reply(302, "", { headers: { location: "https://target.example.com/middle" } });
    for (const [path, status, location] of [
      ["/middle", 303, "/end"],
      ["/end", 200, ""],
    ] as const) {
      agent
        .get("https://target.example.com")
        .intercept({
          path,
          headers: (headers) => {
            const values = JSON.stringify(headers).toLowerCase();
            return !values.includes("secret") && !values.includes("authorization");
          },
        })
        .reply(status, "ok", { headers: location ? { location } : {} });
    }
    try {
      assert.equal(
        (
          await httpRequest("https://source.example.com/start", {
            headers: { Authorization: "Bearer secret", "X-Custom-Secret": "secret-key" },
          })
        ).text,
        "ok",
      );
      agent.assertNoPendingInterceptors();
    } finally {
      await agent.close();
    }
  });

  it("refuses to forward a POST body to another origin on 307", async () => {
    const agent = intercept();
    agent
      .get("https://source.example.com")
      .intercept({ path: "/start", method: "POST" })
      .reply(307, "", { headers: { location: "https://target.example.com/end" } });
    try {
      await assert.rejects(
        httpRequest("https://source.example.com/start", {
          method: "POST",
          body: "private payload",
        }),
        /Cannot redirect a request body/,
      );
      agent.assertNoPendingInterceptors();
    } finally {
      await agent.close();
    }
  });
});
