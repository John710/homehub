import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAuth, sameOrigin } from "@/lib/connections";

describe("sameOrigin", () => {
  it("совпадает по схеме/хосту/порту", () => {
    assert.equal(sameOrigin("https://ha.local/api", "https://ha.local"), true);
    assert.equal(sameOrigin("https://ha.local:8443/api", "https://ha.local"), false);
    assert.equal(sameOrigin("http://ha.local/api", "https://ha.local"), false);
    assert.equal(sameOrigin("https://evil.local/api", "https://ha.local"), false);
  });
});

describe("buildAuth", () => {
  const extra = {};

  it("bearer добавляет Authorization только для своего origin", () => {
    assert.deepEqual(
      buildAuth("bearer", "s3cr3t", extra, "https://ha.local/api", "https://ha.local").headers,
      { Authorization: "Bearer s3cr3t" },
    );
    assert.deepEqual(
      buildAuth("bearer", "s3cr3t", extra, "https://evil.local/api", "https://ha.local").headers,
      {},
    );
  });

  it("apikey_header использует свой или дефолтный заголовок", () => {
    assert.deepEqual(buildAuth("apikey_header", "k", {}, "https://x/api", "https://x").headers, {
      "X-API-Key": "k",
    });
    assert.deepEqual(
      buildAuth("apikey_header", "k", { headerName: "X-Token" }, "https://x/api", "https://x")
        .headers,
      { "X-Token": "k" },
    );
  });

  it("token_query добавляет параметр к URL", () => {
    const { url, headers } = buildAuth(
      "token_query",
      "t",
      { paramName: "access_token" },
      "https://x/api?q=1",
      "https://x",
    );
    assert.deepEqual(headers, {});
    assert.ok(url.includes("access_token=t"));
    assert.ok(url.includes("q=1"));
  });

  it("без секрета или при none ничего не добавляет", () => {
    assert.deepEqual(buildAuth("bearer", null, {}, "https://x/api", "https://x").headers, {});
    assert.deepEqual(buildAuth("none", "s", {}, "https://x/api", "https://x").headers, {});
  });
});
