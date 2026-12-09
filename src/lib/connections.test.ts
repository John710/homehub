import { describe, expect, it } from "vitest";
import { buildAuth, sameOrigin } from "@/lib/connections";

describe("sameOrigin", () => {
  it("совпадает по схеме/хосту/порту", () => {
    expect(sameOrigin("https://ha.local/api", "https://ha.local")).toBe(true);
    expect(sameOrigin("https://ha.local:8443/api", "https://ha.local")).toBe(false);
    expect(sameOrigin("http://ha.local/api", "https://ha.local")).toBe(false);
    expect(sameOrigin("https://evil.local/api", "https://ha.local")).toBe(false);
  });
});

describe("buildAuth", () => {
  const extra = {};

  it("bearer добавляет Authorization только для своего origin", () => {
    expect(
      buildAuth("bearer", "s3cr3t", extra, "https://ha.local/api", "https://ha.local").headers,
    ).toEqual({ Authorization: "Bearer s3cr3t" });
    expect(
      buildAuth("bearer", "s3cr3t", extra, "https://evil.local/api", "https://ha.local").headers,
    ).toEqual({});
  });

  it("apikey_header использует свой или дефолтный заголовок", () => {
    expect(buildAuth("apikey_header", "k", {}, "https://x/api", "https://x").headers).toEqual({
      "X-API-Key": "k",
    });
    expect(
      buildAuth("apikey_header", "k", { headerName: "X-Token" }, "https://x/api", "https://x")
        .headers,
    ).toEqual({ "X-Token": "k" });
  });

  it("token_query добавляет параметр к URL", () => {
    const { url, headers } = buildAuth(
      "token_query",
      "t",
      { paramName: "access_token" },
      "https://x/api?q=1",
      "https://x",
    );
    expect(headers).toEqual({});
    expect(url).toContain("access_token=t");
    expect(url).toContain("q=1");
  });

  it("без секрета или при none ничего не добавляет", () => {
    expect(buildAuth("bearer", null, {}, "https://x/api", "https://x").headers).toEqual({});
    expect(buildAuth("none", "s", {}, "https://x/api", "https://x").headers).toEqual({});
  });
});
