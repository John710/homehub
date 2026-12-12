/** Raster signatures prevent active upstream documents from inheriting the panel origin. */
import assert from "node:assert/strict";
import { it } from "node:test";
import { rasterContentType } from "@/lib/image-content";

it("rejects HTML and SVG and derives the actual raster MIME from bytes", () => {
  assert.equal(rasterContentType(Buffer.from("<script>alert(1)</script>")), null);
  assert.equal(rasterContentType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(rasterContentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(rasterContentType(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), "image/png");
  assert.equal(rasterContentType(Buffer.from("RIFF1234WEBPdata")), "image/webp");
});
