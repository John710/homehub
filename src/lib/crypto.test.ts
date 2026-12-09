import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("crypto: AES-256-GCM", () => {
  it("расшифровывает то, что зашифровал", () => {
    const secret = "s3cret-токен-🔑";
    expect(decryptSecret(encryptSecret(secret))).toBe(secret);
  });

  it("даёт разный шифротекст для одного секрета (случайный IV)", () => {
    const a = encryptSecret("same");
    const b = encryptSecret("same");
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe("same");
    expect(decryptSecret(b)).toBe("same");
  });

  it("не принимает подменённый шифротекст", () => {
    const blob = Buffer.from(encryptSecret("payload"), "base64");
    blob[blob.length - 1] ^= 0xff; // портим тег аутентичности
    expect(() => decryptSecret(blob.toString("base64"))).toThrow();
  });

  it("не принимает обрезанный blob", () => {
    expect(() => decryptSecret(Buffer.alloc(8).toString("base64"))).toThrow(
      /Некорректный secret blob/,
    );
  });

  it("падает, если ключ не задан", () => {
    vi.stubEnv("APP_ENCRYPTION_KEY", "");
    expect(() => encryptSecret("x")).toThrow(/APP_ENCRYPTION_KEY не задан/);
  });

  it("падает, если ключ не 32 байта", () => {
    vi.stubEnv("APP_ENCRYPTION_KEY", Buffer.alloc(16, 1).toString("base64"));
    expect(() => encryptSecret("x")).toThrow(/32-байтовым/);
  });
});
