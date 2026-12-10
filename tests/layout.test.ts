import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardsHeight, findFreeSlot, linkListHeight } from "@/lib/layout";

describe("findFreeSlot", () => {
  it("places at the top-left corner on an empty grid", () => {
    assert.deepEqual(findFreeSlot([], 3, 2), { x: 0, y: 0, w: 3, h: 2 });
  });

  it("places to the right if there is room in the same row", () => {
    const existing = [{ x: 0, y: 0, w: 3, h: 2 }];
    assert.deepEqual(findFreeSlot(existing, 3, 2), { x: 3, y: 0, w: 3, h: 2 });
  });

  it("places below if there is no room to the right", () => {
    const existing = [
      { x: 0, y: 0, w: 6, h: 2 },
      { x: 6, y: 0, w: 6, h: 2 },
    ];
    assert.deepEqual(findFreeSlot(existing, 3, 2), { x: 0, y: 2, w: 3, h: 2 });
  });

  it("does not overlap an existing widget", () => {
    const existing = [{ x: 2, y: 0, w: 4, h: 2 }];
    const slot = findFreeSlot(existing, 2, 2);
    const overlap =
      slot.x < existing[0].x + existing[0].w &&
      existing[0].x < slot.x + slot.w &&
      slot.y < existing[0].y + existing[0].h &&
      existing[0].y < slot.y + slot.h;
    assert.equal(overlap, false);
  });

  it("clamps the width to the columns", () => {
    assert.equal(findFreeSlot([], 20, 2).w, 12);
  });
});

describe("linkListHeight", () => {
  it("grows with the number of links", () => {
    assert.ok(linkListHeight(8) > linkListHeight(2));
  });

  it("at least one row", () => {
    assert.ok(linkListHeight(0) >= 1);
  });
});

describe("cardsHeight", () => {
  it("grows with the number of cards", () => {
    assert.ok(cardsHeight(12, 150) > cardsHeight(2, 150));
  });

  it("a wide widget fits the cards into fewer rows", () => {
    assert.ok(cardsHeight(12, 900) <= cardsHeight(12, 150));
  });

  it("at least two rows", () => {
    assert.ok(cardsHeight(1, 300) >= 2);
  });
});
