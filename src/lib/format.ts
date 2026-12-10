/** HomeHub — small formatting helpers shared by the client components. */

/** A short human size: "512 Б", "24 КБ", "1.2 МБ". */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "0 Б";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}
