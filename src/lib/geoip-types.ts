/** The optional per-connection IPinfo Lite file; safe to import from client components. */
export const MAX_GEOIP_BYTES = 64 * 1024 * 1024;

export interface GeoDatabaseStatus {
  present: boolean;
  available: boolean;
  size: number;
  databaseDate: string | null;
  modifiedAt: number | null;
}
