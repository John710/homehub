/**
 * HomeHub — the Home Assistant domains the "Home Assistant" widget works with.
 *
 * A switch-like entity gets a button that toggles it; a sensor gets a reading. The picker offers
 * only these, so a list of hundreds of automations and updates does not drown the useful ones.
 * The server checks the same list before it calls a service, so nothing else can be toggled.
 */

/** Shown as a button: a press turns the entity on or off. */
export const HA_SWITCH_DOMAINS = ["switch", "light", "input_boolean", "fan"] as const;

/** Shown as a reading (a number with a unit, or on/off). */
export const HA_SENSOR_DOMAINS = ["sensor", "binary_sensor"] as const;

/** What the picker lists. */
export const HA_PICKABLE_DOMAINS: string[] = [...HA_SWITCH_DOMAINS, ...HA_SENSOR_DOMAINS];

export function isHaSwitchDomain(domain: string): boolean {
  return (HA_SWITCH_DOMAINS as readonly string[]).includes(domain);
}

export function isHaSensorDomain(domain: string): boolean {
  return (HA_SENSOR_DOMAINS as readonly string[]).includes(domain);
}

export function isHaPickableDomain(domain: string): boolean {
  return HA_PICKABLE_DOMAINS.includes(domain);
}

/** The domain of an entity id ("light.kitchen" → "light"). */
export function entityDomain(entityId: string): string {
  return entityId.split(".")[0] ?? "";
}
