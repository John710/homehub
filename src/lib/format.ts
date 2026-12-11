/** HomeHub — small formatting helpers shared by the client components. */

const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

/**
 * A short human size in the reader's locale: "512 B", "24 KB", "1.2 MB" in English,
 * with the localized unit symbols in other languages. The locale comes from useLocale().
 */
export function formatBytes(bytes: number, locale: string): string {
  const value = Math.max(0, bytes || 0);
  const index = Math.min(
    BYTE_UNITS.length - 1,
    Math.floor(Math.log(Math.max(1, value)) / Math.log(1024)),
  );
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: BYTE_UNITS[index],
    unitDisplay: "narrow",
    maximumFractionDigits: index === 0 ? 0 : 1,
  }).format(value / 1024 ** index);
}
