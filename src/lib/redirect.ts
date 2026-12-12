/**
 * Returns a safe internal path from the `next` query parameter.
 * Cuts off absolute URLs and scheme-relative `//host`, so a
 * post-login redirect does not lead to a foreign site (open redirect).
 */
export function safeNextPath(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (
    !value.startsWith("/") ||
    value.includes("\\") ||
    [...value].some((char) => char.charCodeAt(0) <= 32)
  )
    return undefined;
  try {
    const base = "https://homehub.invalid";
    const url = new URL(value, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : undefined;
  } catch {
    return undefined;
  }
}
