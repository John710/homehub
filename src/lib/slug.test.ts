import { describe, expect, it } from "vitest";
import { slugify, uniqueSlug } from "@/lib/slug";

describe("slugify", () => {
  it("транслитерирует кириллицу", () => {
    expect(slugify("Моя панель")).toBe("moya-panel");
    expect(slugify("Дом")).toBe("dom");
  });

  it("сохраняет латиницу и цифры, схлопывает разделители", () => {
    expect(slugify("  Hello   World 42  ")).toBe("hello-world-42");
    expect(slugify("a---b")).toBe("a-b");
  });

  it("убирает крайние разделители и спецсимволы", () => {
    expect(slugify("!!! тест ???")).toBe("test");
    expect(slugify("...")).toBe("page");
  });

  it("возвращает 'page' для пустого ввода", () => {
    expect(slugify("")).toBe("page");
    expect(slugify("   ")).toBe("page");
  });
});

describe("uniqueSlug", () => {
  it("возвращает базовый slug, если он свободен", () => {
    expect(uniqueSlug("home", new Set())).toBe("home");
  });

  it("добавляет числовой суффикс при конфликте", () => {
    expect(uniqueSlug("home", new Set(["home"]))).toBe("home-2");
    expect(uniqueSlug("home", new Set(["home", "home-2"]))).toBe("home-3");
  });
});
