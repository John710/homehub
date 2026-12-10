/**
 * HomeHub — icons from the selfh.st/icons collection.
 *
 * Here there are only pure helpers (no server imports), so the module can also be
 * used in client components. Index loading and search live in the
 * `/api/icons` route (the server part).
 */

/** The formats the collection serves. */
export type IconFormat = "svg" | "png" | "webp";
/** Color variant: regular, for the light theme, for the dark theme. */
export type IconVariant = "default" | "light" | "dark";

/** Base URL of the collection via jsDelivr. */
export const SELFHST_BASE = "https://cdn.jsdelivr.net/gh/selfhst/icons@main";
/** The collection index (metadata of all icons). */
export const SELFHST_INDEX_URL = `${SELFHST_BASE}/index.json`;

/** A link to a specific icon file (format + variant). */
export function selfhstIconUrl(
  ref: string,
  format: IconFormat,
  variant: IconVariant = "default",
): string {
  const suffix = variant === "default" ? "" : `-${variant}`;
  return `${SELFHST_BASE}/${format}/${ref}${suffix}.${format}`;
}

/**
 * Tries to guess an icon slug from a Docker image name.
 *
 * "linuxserver/nextcloud:latest" → "nextcloud",
 * "ghcr.io/immich-app/immich" → "immich", "redis:7-alpine" → "redis".
 */
export function guessIconRef(image: string): string | undefined {
  if (!image) return undefined;
  let value = image.trim().toLowerCase();
  // We drop the digest, then the tag.
  value = value.split("@")[0];
  const lastSlash = value.lastIndexOf("/");
  const colon = value.indexOf(":", lastSlash + 1);
  if (colon !== -1) value = value.slice(0, colon);
  // We drop the registry host (if there is a dot before the first slash).
  const firstSlash = value.indexOf("/");
  if (firstSlash !== -1 && value.slice(0, firstSlash).includes(".")) {
    value = value.slice(firstSlash + 1);
  }
  // The last path segment is the application name.
  const segment = value.split("/").pop() ?? value;
  let ref = segment.replace(/[_.]/g, "-").replace(/[^a-z0-9-]/g, "");
  ref = ref.replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  ref = ref.replace(/-docker$/, "");
  return ref || undefined;
}

/** Minimal icon metadata from the selfh.st index. */
export interface SelfhstIcon {
  name: string;
  ref: string;
  svg: boolean;
  light: boolean;
  dark: boolean;
  category: string;
  tags: string;
}

/** Search over the index: an empty query returns the first N icons. */
export function searchIcons(icons: SelfhstIcon[], query: string, limit = 48): SelfhstIcon[] {
  const q = query.trim().toLowerCase();
  if (!q) return icons.slice(0, limit);
  const scored: Array<{ icon: SelfhstIcon; score: number }> = [];
  for (const icon of icons) {
    const ref = icon.ref;
    const name = icon.name.toLowerCase();
    const tags = icon.tags.toLowerCase();
    let score = -1;
    if (ref === q) score = 0;
    else if (ref.startsWith(q)) score = 1;
    else if (name.startsWith(q)) score = 2;
    else if (ref.includes(q)) score = 3;
    else if (name.includes(q)) score = 4;
    else if (tags.includes(q)) score = 5;
    if (score >= 0) scored.push({ icon, score });
  }
  scored.sort((a, b) => a.score - b.score || a.icon.name.localeCompare(b.icon.name));
  return scored.slice(0, limit).map((s) => s.icon);
}
