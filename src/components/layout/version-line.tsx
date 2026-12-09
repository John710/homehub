import { APP_VERSION } from "@/lib/app-version";

/** Строка версии в подвале (как version-line.tsx в familee). */
export function VersionLine() {
  return <span>v{APP_VERSION}</span>;
}
