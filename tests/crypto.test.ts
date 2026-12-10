import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

/** The key is set by loader.mjs; tests that corrupt it restore the value. */
const originalKey = process.env.APP_ENCRYPTION_KEY;
afterEach(() => {
  process.env.APP_ENCRYPTION_KEY = originalKey;
});

describe("crypto: AES-256-GCM", () => {
  it("decrypts what it encrypted", () => {
    const secret = "s3cret-токен-🔑";
    assert.equal(decryptSecret(encryptSecret(secret)), secret);
  });

  it("produces different ciphertext for the same secret (random IV)", () => {
    const a = encryptSecret("same");
    const b = encryptSecret("same");
    assert.notEqual(a, b);
    assert.equal(decryptSecret(a), "same");
    assert.equal(decryptSecret(b), "same");
  });

  it("rejects tampered ciphertext", () => {
    const blob = Buffer.from(encryptSecret("payload"), "base64");
    blob[blob.length - 1] ^= 0xff;
    assert.throws(() => decryptSecret(blob.toString("base64")));
  });

  it("rejects a truncated blob", () => {
    assert.throws(
      () => decryptSecret(Buffer.alloc(8).toString("base64")),
      /Некорректный secret blob/,
    );
  });

  it("throws if the key is not set", () => {
    process.env.APP_ENCRYPTION_KEY = "";
    assert.throws(() => encryptSecret("x"), /APP_ENCRYPTION_KEY не задан/);
  });

  it("throws if the key is not 32 bytes", () => {
    process.env.APP_ENCRYPTION_KEY = Buffer.alloc(16, 1).toString("base64");
    assert.throws(() => encryptSecret("x"), /32-байтовым/);
  });
});
