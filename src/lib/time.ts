/** City name from an IANA zone: "Europe/Moscow" → "Moscow", "America/New_York" → "New York". */
export function cityFromZone(zone: string | undefined): string {
  if (!zone) return "";
  const last = zone.split("/").at(-1) ?? zone;
  return last.replace(/_/g, " ");
}

/** Checks that the zone is known to Intl; otherwise undefined. */
export function validTimeZone(zone: string | undefined): string | undefined {
  if (!zone) return undefined;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

/** Hours/minutes/seconds in the given zone (or the local one if the zone is unset/invalid). */
export function zonedTime(
  date: Date,
  timeZone?: string,
): { hour: number; minute: number; second: number } {
  const tz = validTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { hour: get("hour") % 24, minute: get("minute"), second: get("second") };
}
