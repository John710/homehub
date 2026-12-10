import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { guessIconRef, type SelfhstIcon, searchIcons, selfhstIconUrl } from "@/lib/selfhst";

describe("guessIconRef", () => {
  it("takes the last path segment", () => {
    assert.equal(guessIconRef("linuxserver/nextcloud:latest"), "nextcloud");
    assert.equal(guessIconRef("ghcr.io/immich-app/immich"), "immich");
  });

  it("drops the tag and digest", () => {
    assert.equal(guessIconRef("redis:7-alpine"), "redis");
    assert.equal(guessIconRef("nginx@sha256:abc"), "nginx");
  });

  it("normalizes underscores and dots", () => {
    assert.equal(guessIconRef("my_app.local"), "my-app-local");
  });

  it("returns undefined for an empty string", () => {
    assert.equal(guessIconRef(""), undefined);
  });
});

describe("selfhstIconUrl", () => {
  it("builds a URL with the variant and format", () => {
    assert.equal(
      selfhstIconUrl("nginx", "png", "dark"),
      "https://cdn.jsdelivr.net/gh/selfhst/icons@main/png/nginx-dark.png",
    );
    assert.equal(
      selfhstIconUrl("nginx", "svg"),
      "https://cdn.jsdelivr.net/gh/selfhst/icons@main/svg/nginx.svg",
    );
  });
});

function icon(ref: string, name = ref): SelfhstIcon {
  return { name, ref, svg: true, light: true, dark: true, category: "", tags: "" };
}

describe("searchIcons", () => {
  const icons = [icon("postgres", "PostgreSQL"), icon("nextcloud", "Nextcloud"), icon("nginx")];

  it("an exact match comes first", () => {
    assert.equal(searchIcons(icons, "nginx")[0].ref, "nginx");
  });

  it("searches by prefix", () => {
    assert.deepEqual(
      searchIcons(icons, "next").map((i) => i.ref),
      ["nextcloud"],
    );
  });

  it("an empty query returns the start of the list", () => {
    assert.equal(searchIcons(icons, "").length, 3);
  });

  it("an unknown query finds nothing", () => {
    assert.deepEqual(searchIcons(icons, "zzz"), []);
  });
});
