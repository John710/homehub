import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeNextPath } from "@/lib/redirect";

describe("safeNextPath", () => {
  it("rejects paths that normalize into an external origin", () => {
    for (const value of [
      "/\\evil.example.com",
      "//evil.example.com",
      "/\t/evil.example.com",
      "https://evil.example.com",
    ]) {
      assert.equal(safeNextPath(value), undefined, value);
    }
    assert.equal(safeNextPath("/p/home?x=1#widget"), "/p/home?x=1#widget");
  });
});
