/** Certificate probes must connect to checked addresses and keep endpoint caches separate. */
import assert from "node:assert/strict";
import dns from "node:dns/promises";
import { EventEmitter } from "node:events";
import { syncBuiltinESMExports } from "node:module";
import { afterEach, it, mock } from "node:test";
import tls from "node:tls";
import { certDaysLeft } from "@/lib/tls-certificate";

afterEach(() => {
  mock.restoreAll();
  syncBuiltinESMExports();
});

function stubProbe(address: string) {
  const connections: tls.ConnectionOptions[] = [];
  const resolve = mock.method(dns, "lookup", async () => [{ address, family: 4 }]);
  mock.method(tls, "connect", (options: tls.ConnectionOptions, callback: () => void) => {
    connections.push(options);
    const socket = Object.assign(new EventEmitter(), {
      getPeerCertificate: () => ({
        valid_to: new Date(
          Date.now() + (options.port === 8443 ? 5 : 30) * 86_400_000,
        ).toUTCString(),
      }),
      end() {},
      destroy() {},
    });
    queueMicrotask(callback);
    return socket as unknown as tls.TLSSocket;
  });
  syncBuiltinESMExports();
  return { connections, resolve };
}

it("pins the validated IP and preserves the DNS name for SNI", async () => {
  const { connections, resolve } = stubProbe("93.184.216.34");
  assert.equal(await certDaysLeft("https://pin.example.com"), 30);
  assert.equal(resolve.mock.calls.length, 1);
  assert.equal(connections[0].host, "93.184.216.34");
  assert.equal(connections[0].servername, "pin.example.com");
});

it("does not connect when DNS returns a forbidden address", async () => {
  const { connections } = stubProbe("127.0.0.1");
  assert.equal(await certDaysLeft("https://blocked.example.com"), null);
  assert.equal(connections.length, 0);
});

it("caches each port separately and reuses only the matching endpoint", async () => {
  const { connections } = stubProbe("93.184.216.34");
  assert.equal(await certDaysLeft("https://ports.example.com"), 30);
  assert.equal(await certDaysLeft("https://ports.example.com:8443"), 5);
  assert.equal(await certDaysLeft("https://ports.example.com:443/path"), 30);
  assert.equal(connections.length, 2);
});
