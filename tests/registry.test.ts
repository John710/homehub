import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localDigest, parseImageRef } from "@/lib/registry";

describe("parseImageRef", () => {
  it("официальный образ Docker Hub", () => {
    assert.deepEqual(parseImageRef("nginx:1.27"), {
      registry: "registry-1.docker.io",
      repository: "library/nginx",
      tag: "1.27",
    });
  });

  it("образ с namespace", () => {
    assert.deepEqual(parseImageRef("linuxserver/nextcloud:latest"), {
      registry: "registry-1.docker.io",
      repository: "linuxserver/nextcloud",
      tag: "latest",
    });
  });

  it("ghcr", () => {
    assert.deepEqual(parseImageRef("ghcr.io/immich-app/immich:v1.100"), {
      registry: "ghcr.io",
      repository: "immich-app/immich",
      tag: "v1.100",
    });
  });

  it("без тега — latest", () => {
    assert.deepEqual(parseImageRef("redis"), {
      registry: "registry-1.docker.io",
      repository: "library/redis",
      tag: "latest",
    });
  });

  it("отбрасывает digest", () => {
    assert.deepEqual(parseImageRef("nginx@sha256:abc"), {
      registry: "registry-1.docker.io",
      repository: "library/nginx",
      tag: "latest",
    });
  });
});

describe("localDigest", () => {
  const ref = parseImageRef("linuxserver/nextcloud:latest");
  it("находит digest по имени", () => {
    assert.ok(ref);
    assert.equal(localDigest(["linuxserver/nextcloud@sha256:deadbeef"], ref), "sha256:deadbeef");
  });

  it("null без digest", () => {
    assert.ok(ref);
    assert.equal(localDigest([], ref), null);
  });
});
