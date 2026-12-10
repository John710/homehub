import { APP_VERSION } from "@/lib/app-version";

/** Version line in the footer (as version-line.tsx in familee). */
export function VersionLine() {
  return <span>v{APP_VERSION}</span>;
}
