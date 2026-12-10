import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { httpRequest } from "@/lib/http";
import { SsrfError } from "@/lib/ssrf";

/**
 * Verifies that the SSRF gate sits before the request itself: a forbidden address
 * is rejected before any network access.
 */
describe("httpRequest: SSRF check before the request", () => {
  it("does not go to loopback", async () => {
    await assert.rejects(httpRequest("http://127.0.0.1:9/"), SsrfError);
  });

  it("does not go to cloud metadata", async () => {
    await assert.rejects(httpRequest("http://169.254.169.254/latest/meta-data/"), SsrfError);
  });

  it("does not go over a forbidden scheme", async () => {
    await assert.rejects(httpRequest("file:///etc/passwd"), SsrfError);
  });
});
