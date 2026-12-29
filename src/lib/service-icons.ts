import { guessIconRef } from "@/lib/selfhst";

/**
 * Built-in icons of our services: substituted right away, without contacting selfh.st/icons.
 * The key is a normalized name (matches guessIconRef by image/service name).
 */
export const SERVICE_ICONS: Record<string, string> = {
  familee: "/icons/familee.svg",
  finapp: "/icons/finapp.svg",
  fitapp: "/icons/fitapp.svg",
  homehub: "/icons/homehub.svg",
};

/** An icon of our service by image or service name, or undefined. */
export function matchServiceIcon(value: string): string | undefined {
  const ref = guessIconRef(value);
  return ref ? SERVICE_ICONS[ref] : undefined;
}
