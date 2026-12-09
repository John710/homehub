import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

/** Ключ задаёт loader.mjs; тесты, которые его портят, возвращают значение назад. */
const originalKey = process.env.APP_ENCRYPTION_KEY;
afterEach(() => {
  process.env.APP_ENCRYPTION_KEY = originalKey;
});

describe("crypto: AES-256-GCM", () => {
  it("расшифровывает то, что зашифровал", () => {
    const secret = "s3cret-токен-🔑";
    assert.equal(decryptSecret(encryptSecret(secret)), secret);
  });

  it("даёт разный шифротекст для одного секрета (случайный IV)", () => {
    const a = encryptSecret("same");
    const b = encryptSecret("same");
    assert.notEqual(a, b);
    assert.equal(decryptSecret(a), "same");
    assert.equal(decryptSecret(b), "same");
  });

  it("не принимает подменённый шифротекст", () => {
    const blob = Buffer.from(encryptSecret("payload"), "base64");
    blob[blob.length - 1] ^= 0xff;
    assert.throws(() => decryptSecret(blob.toString("base64")));
  });

  it("не принимает обрезанный blob", () => {
    assert.throws(
      () => decryptSecret(Buffer.alloc(8).toString("base64")),
      /Некорректный secret blob/,
    );
  });

  it("падает, если ключ не задан", () => {
    process.env.APP_ENCRYPTION_KEY = "";
    assert.throws(() => encryptSecret("x"), /APP_ENCRYPTION_KEY не задан/);
  });

  it("падает, если ключ не 32 байта", () => {
    process.env.APP_ENCRYPTION_KEY = Buffer.alloc(16, 1).toString("base64");
    assert.throws(() => encryptSecret("x"), /32-байтовым/);
  });
});
