/**
 * Returns a safe internal path from the `next` query parameter.
 * Cuts off absolute URLs and scheme-relative `//host`, so a
 * post-login redirect does not lead to a foreign site (open redirect).
 */
export function safeNextPath(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  return value;
}
