import type { HostType } from "@/lib/infra";

/**
 * HomeHub — the built-in icons for the machine types of an agent connection.
 *
 * Drawn inline with `currentColor`, so they follow the theme; an owner may upload a custom icon,
 * which is shown as a plain image instead (see components/connections/connections-manager.tsx).
 */

function Glyph({ type }: { type: HostType }) {
  switch (type) {
    case "server":
      return (
        <>
          <rect x="3" y="4" width="18" height="6" rx="1.5" />
          <rect x="3" y="14" width="18" height="6" rx="1.5" />
          <circle cx="6.5" cy="7" r="0.7" fill="currentColor" />
          <circle cx="6.5" cy="17" r="0.7" fill="currentColor" />
        </>
      );
    case "raspberry":
      return (
        <>
          <circle cx="12" cy="13.5" r="6.5" />
          <path d="M12 7c-.6-2-2.4-3-4-2.6.4 1.7 2 2.8 4 2.9" />
          <path d="M12 7c.6-2 2.4-3 4-2.6-.4 1.7-2 2.8-4 2.9" />
          <path d="M8.5 13.5h7" />
        </>
      );
    case "nas":
      return (
        <>
          <rect x="3" y="4" width="18" height="5" rx="1.5" />
          <rect x="3" y="9.5" width="18" height="5" rx="1.5" />
          <rect x="3" y="15" width="18" height="5" rx="1.5" />
          <circle cx="6.5" cy="6.5" r="0.7" fill="currentColor" />
          <circle cx="6.5" cy="12" r="0.7" fill="currentColor" />
          <circle cx="6.5" cy="17.5" r="0.7" fill="currentColor" />
        </>
      );
    case "router":
      return (
        <>
          <rect x="3" y="13" width="18" height="7" rx="2" />
          <path d="M8 13V9" />
          <path d="M16 13V9" />
          <circle cx="8" cy="16.5" r="0.7" fill="currentColor" />
          <circle cx="11" cy="16.5" r="0.7" fill="currentColor" />
        </>
      );
    case "pc":
      return (
        <>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M9 20h6" />
          <path d="M12 16v4" />
        </>
      );
    case "laptop":
      return (
        <>
          <rect x="5" y="4" width="14" height="10" rx="1.5" />
          <path d="M3 18h18l-1.5 2h-15z" />
        </>
      );
    default:
      return (
        <>
          <rect x="6" y="6" width="12" height="12" rx="2" />
          <path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3" />
        </>
      );
  }
}

export function HostIcon({ type, className = "size-5" }: { type: HostType; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <Glyph type={type} />
    </svg>
  );
}
