import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slugify, uniqueSlug } from "@/lib/slug";

describe("slugify", () => {
  it("транслитерирует кириллицу", () => {
    assert.equal(slugify("Моя панель"), "moya-panel");
    assert.equal(slugify("Дом"), "dom");
  });

  it("сохраняет латиницу и цифры, схлопывает разделители", () => {
    assert.equal(slugify("  Hello   World 42  "), "hello-world-42");
    assert.equal(slugify("a---b"), "a-b");
  });

  it("убирает крайние разделители и спецсимволы", () => {
    assert.equal(slugify("!!! тест ???"), "test");
    assert.equal(slugify("..."), "page");
  });

  it("возвращает 'page' для пустого ввода", () => {
    assert.equal(slugify(""), "page");
    assert.equal(slugify("   "), "page");
  });
});

describe("uniqueSlug", () => {
  it("возвращает базовый slug, если он свободен", () => {
    assert.equal(uniqueSlug("home", new Set()), "home");
  });

  it("добавляет числовой суффикс при конфликте", () => {
    assert.equal(uniqueSlug("home", new Set(["home"])), "home-2");
    assert.equal(uniqueSlug("home", new Set(["home", "home-2"])), "home-3");
  });
});
