"use client";

/**
 * HomeHub — the user's pages in the top bar.
 *
 * The start page opens at "/", every other page at /p/<slug>; the current one is highlighted. The
 * list scrolls sideways when it does not fit, and on a narrow screen it is hidden: there the
 * command palette (Ctrl/Cmd+K) is the way to a page.
 */

import { Link, usePathname } from "@/i18n/navigation";
import type { PageSummary } from "@/lib/pages";

export function PagesNav({ pages }: { pages: PageSummary[] }) {
  const pathname = usePathname();
  // The start page is reached through the logo, so only the pages the owner made are listed.
  const created = pages.filter((page) => !page.isStart);

  if (created.length === 0) return null;

  return (
    <nav className="hidden min-w-0 items-center gap-0.5 overflow-x-auto sm:flex">
      {created.map((page) => {
        const href = `/p/${page.slug}`;
        const active = pathname === href;
        return (
          <Link
            key={page.id}
            href={href}
            className={`shrink-0 rounded-field px-2 py-1 text-sm transition-colors ${
              active
                ? "bg-base-200 font-medium"
                : "text-base-content/70 hover:bg-base-200/60 hover:text-base-content"
            }`}
          >
            {page.icon ? `${page.icon} ` : ""}
            {page.title}
          </Link>
        );
      })}
    </nav>
  );
}
