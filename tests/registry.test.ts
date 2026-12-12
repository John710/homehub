import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localDigest, parseImageRef } from "@/lib/registry";

describe("parseImageRef", () => {
  it("parses official, namespaced, registry, untagged and digest references", () => {
    const cases: Array<[string, ReturnType<typeof parseImageRef>]> = [
      [
        "nginx:1.27",
        { registry: "registry-1.docker.io", repository: "library/nginx", tag: "1.27" },
      ],
      [
        "linuxserver/nextcloud:latest",
        { registry: "registry-1.docker.io", repository: "linuxserver/nextcloud", tag: "latest" },
      ],
      [
        "ghcr.io/immich-app/immich:v1.100",
        { registry: "ghcr.io", repository: "immich-app/immich", tag: "v1.100" },
      ],
      ["redis", { registry: "registry-1.docker.io", repository: "library/redis", tag: "latest" }],
      [
        "nginx@sha256:abc",
        {
          registry: "registry-1.docker.io",
          repository: "library/nginx",
          tag: "latest",
          digest: "sha256:abc",
        },
      ],
    ];
    for (const [input, expected] of cases) {
      assert.deepEqual(parseImageRef(input), expected, input);
    }
  });
});

describe("localDigest", () => {
  const ref = parseImageRef("linuxserver/nextcloud:latest");
  it("finds the digest by name", () => {
    assert.ok(ref);
    assert.equal(localDigest(["linuxserver/nextcloud@sha256:deadbeef"], ref), "sha256:deadbeef");
  });

  it("null without a digest", () => {
    assert.ok(ref);
    assert.equal(localDigest([], ref), null);
  });
});
