"use client";

import { User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/providers/i18n-provider";
import { authClient } from "@/lib/auth-client";

export function ProfileMenu({ name }: { name: string }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setOpen(false);
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm gap-2"
        aria-label={t("nav.profile")}
        title={t("nav.profile")}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <User className="size-4" />
        <span className="hidden max-w-32 truncate sm:inline">{name}</span>
      </button>

      {open && (
        <ul className="menu absolute right-0 z-30 mt-2 w-52 rounded-box bg-base-100 p-2 shadow-lg ring-1 ring-base-300">
          <li>
            <Link href="/profile" onClick={() => setOpen(false)}>
              {t("nav.profile")}
            </Link>
          </li>
          <li>
            <Link href="/settings" onClick={() => setOpen(false)}>
              {t("nav.settings")}
            </Link>
          </li>
          <li>
            <button type="button" onClick={() => void signOut()}>
              {t("signOut")}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
