"use client";

/**
 * HomeHub — sign-out button for this device.
 *
 * Ends the session on the server, then goes to the sign-in page. It sits in the profile menu.
 */

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onClick() {
    startTransition(async () => {
      try {
        if ("serviceWorker" in navigator) {
          const registration = await navigator.serviceWorker.getRegistration("/sw.js");
          const subscription = await registration?.pushManager.getSubscription();
          if (subscription) {
            await fetch("/api/push/unsubscribe", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ endpoint: subscription.endpoint }),
            });
            await subscription.unsubscribe();
          }
        }
      } catch {
        /* Signing out must remain possible when push is unavailable. */
      }
      await authClient.signOut();
      router.replace("/sign-in");
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 rounded-field px-3 py-2 text-left text-sm text-error transition-colors hover:bg-base-200 disabled:opacity-60"
      onClick={onClick}
      disabled={pending}
    >
      <LogOut className="size-4" aria-hidden="true" />
      {t("signOut")}
    </button>
  );
}
