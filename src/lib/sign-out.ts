/** HomeHub browser cleanup and session termination, retained by the shared profile menu adapter. */
import { authClient } from "@/lib/auth-client";
export async function signOutLocalSession(): Promise<void> {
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
    /* Signing out remains possible when push is unavailable. */
  }
  const result = await authClient.signOut();
  if (result.error) throw new Error("Sign out failed");
}
