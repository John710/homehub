import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { LEGACY_HOMEHUB, LEGACY_PLAINTEXT } from "./secret-crypto-vectors.mjs";

describe("HomeHub crypto adapter", () => {
  it("writes versioned secrets and reads existing connection/notification blobs", () => {
    assert.equal(decryptSecret(encryptSecret("s3cret-токен-🔑")), "s3cret-токен-🔑");
    assert.equal(decryptSecret(LEGACY_HOMEHUB), LEGACY_PLAINTEXT);
    assert.match(encryptSecret(""), /^suite-secret:v1:/);
  });
  it("throws on corrupt and unknown-version stored values", () => {
    for (const value of ["suite-secret:v2:invalid", "suite-secret:v1:invalid", "short"]) {
      assert.throws(() => decryptSecret(value));
    }
  });
  for (const key of ["", Buffer.alloc(16, 1).toString("base64")]) {
    it("validates the raw environment key in an isolated module import", () => {
      const child = spawnSync(
        process.execPath,
        [
          "--import",
          "./tests/loader.mjs",
          "--input-type=module",
          "-e",
          'const {encryptSecret}=await import("./src/lib/crypto.ts");encryptSecret("x")',
        ],
        {
          cwd: process.cwd(),
          env: { ...process.env, APP_ENCRYPTION_KEY: key },
          encoding: "utf8",
        },
      );
      assert.notEqual(child.status, 0);
      assert.match(child.stderr, /APP_ENCRYPTION_KEY/);
    });
  }
});
