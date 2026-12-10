import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slugify, uniqueSlug } from "@/lib/slug";

describe("slugify", () => {
  it("transliterates Cyrillic", () => {
    assert.equal(slugify("Моя панель"), "moya-panel");
    assert.equal(slugify("Дом"), "dom");
  });

  it("keeps Latin letters and digits, collapses separators", () => {
    assert.equal(slugify("  Hello   World 42  "), "hello-world-42");
    assert.equal(slugify("a---b"), "a-b");
  });

  it("strips edge separators and special characters", () => {
    assert.equal(slugify("!!! тест ???"), "test");
    assert.equal(slugify("..."), "page");
  });

  it("returns 'page' for empty input", () => {
    assert.equal(slugify(""), "page");
    assert.equal(slugify("   "), "page");
  });
});

describe("uniqueSlug", () => {
  it("returns the base slug if it is free", () => {
    assert.equal(uniqueSlug("home", new Set()), "home");
  });

  it("adds a numeric suffix on conflict", () => {
    assert.equal(uniqueSlug("home", new Set(["home"])), "home-2");
    assert.equal(uniqueSlug("home", new Set(["home", "home-2"])), "home-3");
  });
});
