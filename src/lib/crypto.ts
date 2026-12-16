import { env } from "./env";
import {
  decodeSecretKey,
  decryptLegacyHomehub,
  decryptVersionedSecret,
  encryptVersionedSecret,
  isVersionedSecret,
} from "./secret-crypto.mjs";

function getKey(): Buffer {
  return decodeSecretKey(env.APP_ENCRYPTION_KEY, "base64", "APP_ENCRYPTION_KEY");
}

/** New writes use the shared authenticated versioned format; old blobs remain readable. */
export function encryptSecret(plaintext: string): string {
  return encryptVersionedSecret(plaintext, getKey());
}

export function decryptSecret(blob: string): string {
  return isVersionedSecret(blob)
    ? decryptVersionedSecret(blob, getKey())
    : decryptLegacyHomehub(blob, getKey());
}
