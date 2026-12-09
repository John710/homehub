import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { guessIconRef, type SelfhstIcon, searchIcons, selfhstIconUrl } from "@/lib/selfhst";

describe("guessIconRef", () => {
  it("берёт последний сегмент пути", () => {
    assert.equal(guessIconRef("linuxserver/nextcloud:latest"), "nextcloud");
    assert.equal(guessIconRef("ghcr.io/immich-app/immich"), "immich");
  });

  it("отбрасывает тег и digest", () => {
    assert.equal(guessIconRef("redis:7-alpine"), "redis");
    assert.equal(guessIconRef("nginx@sha256:abc"), "nginx");
  });

  it("нормализует подчёркивания и точки", () => {
    assert.equal(guessIconRef("my_app.local"), "my-app-local");
  });

  it("возвращает undefined для пустой строки", () => {
    assert.equal(guessIconRef(""), undefined);
  });
});

describe("selfhstIconUrl", () => {
  it("строит URL с вариантом и форматом", () => {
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

  it("точное совпадение идёт первым", () => {
    assert.equal(searchIcons(icons, "nginx")[0].ref, "nginx");
  });

  it("ищет по началу", () => {
    assert.deepEqual(
      searchIcons(icons, "next").map((i) => i.ref),
      ["nextcloud"],
    );
  });

  it("пустой запрос отдаёт начало списка", () => {
    assert.equal(searchIcons(icons, "").length, 3);
  });

  it("неизвестный запрос ничего не находит", () => {
    assert.deepEqual(searchIcons(icons, "zzz"), []);
  });
});
