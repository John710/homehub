import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardsHeight, findFreeSlot, linkListHeight } from "@/lib/layout";

describe("findFreeSlot", () => {
  it("на пустой сетке ставит в левый верхний угол", () => {
    assert.deepEqual(findFreeSlot([], 3, 2), { x: 0, y: 0, w: 3, h: 2 });
  });

  it("ставит справа, если есть место в той же строке", () => {
    const existing = [{ x: 0, y: 0, w: 3, h: 2 }];
    assert.deepEqual(findFreeSlot(existing, 3, 2), { x: 3, y: 0, w: 3, h: 2 });
  });

  it("ставит снизу, если справа места нет", () => {
    const existing = [
      { x: 0, y: 0, w: 6, h: 2 },
      { x: 6, y: 0, w: 6, h: 2 },
    ];
    assert.deepEqual(findFreeSlot(existing, 3, 2), { x: 0, y: 2, w: 3, h: 2 });
  });

  it("не накладывается на существующий виджет", () => {
    const existing = [{ x: 2, y: 0, w: 4, h: 2 }];
    const slot = findFreeSlot(existing, 2, 2);
    const overlap =
      slot.x < existing[0].x + existing[0].w &&
      existing[0].x < slot.x + slot.w &&
      slot.y < existing[0].y + existing[0].h &&
      existing[0].y < slot.y + slot.h;
    assert.equal(overlap, false);
  });

  it("ограничивает ширину колонками", () => {
    assert.equal(findFreeSlot([], 20, 2).w, 12);
  });
});

describe("linkListHeight", () => {
  it("растёт с числом ссылок", () => {
    assert.ok(linkListHeight(8) > linkListHeight(2));
  });

  it("не меньше одной строки", () => {
    assert.ok(linkListHeight(0) >= 1);
  });
});

describe("cardsHeight", () => {
  it("растёт с числом карточек", () => {
    assert.ok(cardsHeight(12, 150) > cardsHeight(2, 150));
  });

  it("широкий виджет умещает карточки в меньшее число рядов", () => {
    assert.ok(cardsHeight(12, 900) <= cardsHeight(12, 150));
  });

  it("не меньше двух строк", () => {
    assert.ok(cardsHeight(1, 300) >= 2);
  });
});
