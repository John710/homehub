"use client";

/**
 * HomeHub — push and shoutrrr settings of the profile, as in FinApp.
 *
 * Browser push: the VAPID keys are generated per user (the private one encrypted), this
 * browser subscribes through the service worker, and the subscription is stored server-side.
 * Shoutrrr: one encrypted multi-target URL field (webhooks and service URLs), shown back
 * only as a mask. Test buttons send a push / a bell entry to prove the wiring.
 */

import { Bell, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import {
  detectShoutrrrProvider,
  normalizeShoutrrrUrl,
  SHOUTRRR_PROVIDERS,
  shoutrrrUrlProblem,
  splitShoutrrrTargets,
} from "@/lib/notify-types";

const MASK = "••••••••••";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const base64Standard = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64Standard);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function PushSection() {
  const t = useTranslations();
  const confirm = useConfirm();
  const [supported, setSupported] = useState(false);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [vapidKey, setVapidKey] = useState<string | null>(null);
  const [vapidEmail, setVapidEmail] = useState("");
  const [vapidSubjectEmail, setVapidSubjectEmail] = useState<string | null>(null);
  const [shoutrrrUrl, setShoutrrrUrl] = useState("");
  const [shoutrrrSaved, setShoutrrrSaved] = useState(false);
  const [shoutrrrProvider, setShoutrrrProvider] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The service worker is registered once, because pushManager needs it; the VAPID public key
  // says whether the keys have been generated yet. The key and the settings are fetched even
  // where push is unsupported, so the generate/regenerate wording follows the server truth.
  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      window.isSecureContext;
    setSupported(ok);
    let active = true;
    void (async () => {
      let existing: PushSubscription | null = null;
      if (ok) {
        try {
          const registration = await navigator.serviceWorker.register("/sw.js");
          existing = await registration.pushManager.getSubscription();
        } catch {
          // Without a service worker the switch simply stays off.
        }
      }
      try {
        const res = await fetch("/api/push/vapid-public-key");
        if (!res.ok) throw new Error("Push settings could not be loaded");
        const data = (await res.json()) as { publicKey: string | null };
        if (active) setVapidKey(data.publicKey);
        if (existing) {
          const actual = existing.options.applicationServerKey;
          const expected = data.publicKey ? urlBase64ToUint8Array(data.publicKey) : null;
          const matches =
            actual &&
            expected &&
            new Uint8Array(actual).length === expected.length &&
            new Uint8Array(actual).every((value, index) => value === expected[index]);
          const status = await fetch(
            `/api/push/subscribe?endpoint=${encodeURIComponent(existing.endpoint)}`,
          );
          if (!status.ok) throw new Error("Push subscription could not be checked");
          const owned = ((await status.json()) as { subscribed: boolean }).subscribed;
          if (!matches || !owned) {
            await existing.unsubscribe();
            existing = null;
          }
          if (active) setSubscription(existing);
        }
      } catch {
        if (active) setVapidKey(null);
      }
      try {
        const res = await fetch("/api/profile/notifications");
        const data = (await res.json()) as {
          shoutrrrUrl?: string | null;
          vapidSubjectEmail?: string | null;
        };
        if (!active) return;
        setShoutrrrUrl(data.shoutrrrUrl ?? "");
        setShoutrrrSaved(Boolean(data.shoutrrrUrl));
        setVapidSubjectEmail(data.vapidSubjectEmail ?? null);
        if (data.vapidSubjectEmail) setVapidEmail(data.vapidSubjectEmail);
      } catch {
        // The fields simply stay empty.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function enablePush() {
    setError(null);
    setMessage(null);
    if (!supported) {
      setError(t("notifications.pushRequireHttps"));
      return;
    }
    if (!vapidKey) {
      setError(t("notifications.pushNotConfigured"));
      return;
    }
    if (Notification.permission === "denied") {
      setError(t("notifications.pushDenied"));
      return;
    }
    if (Notification.permission !== "granted") {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError(t("notifications.pushNotGranted"));
        return;
      }
    }
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      const ready = registration.active ? registration : await navigator.serviceWorker.ready;
      const created = await ready.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: created.toJSON() }),
      });
      if (!res.ok) throw new Error("subscribe failed");
      setSubscription(created);
      setMessage(t("notifications.pushEnabled"));
    } catch {
      setError(t("notifications.pushEnableFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function disablePush() {
    if (!subscription) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      // Tell the server first: a browser-only unsubscribe would leave a dead endpoint behind.
      await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      await subscription.unsubscribe().catch(() => {});
      setSubscription(null);
      setMessage(t("notifications.pushDisabled"));
    } catch {
      setError(t("notifications.pushDisableFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function sendTestPush() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/push/send-test", { method: "POST" });
      if (!res.ok) throw new Error("send-test failed");
      const data = (await res.json()) as { sent: number; failed: number };
      setMessage(t("notifications.testPushResult", { sent: data.sent, failed: data.failed }));
    } catch {
      setError(t("notifications.testPushFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function sendTestBell() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/push/send-test-bell", { method: "POST" });
      if (!res.ok) throw new Error("send-test-bell failed");
      setMessage(t("notifications.testBellSent"));
    } catch {
      setError(t("notifications.testBellFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function generateVapid() {
    const email = vapidEmail.trim();
    if (!email) return;
    const regenerating = Boolean(vapidKey);
    const confirmed = await confirm({
      title: regenerating ? t("profile.vapidRegenerate") : t("profile.vapidGenerate"),
      description: regenerating
        ? t("profile.vapidGenerateConfirm")
        : t("profile.vapidGenerateFirstConfirm"),
      confirmLabel: regenerating ? t("profile.vapidRegenerate") : t("profile.vapidGenerate"),
    });
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/push/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subject: email }),
      });
      if (!res.ok) throw new Error("generate failed");
      const data = (await res.json()) as { publicKey: string };
      setVapidKey(data.publicKey);
      setVapidSubjectEmail(email);
      // The server dropped every subscription: this browser's one is tied to the old keys.
      if (subscription) {
        await subscription.unsubscribe().catch(() => {});
        setSubscription(null);
      }
      setMessage(t("profile.vapidGeneratedSuccess"));
    } catch {
      setError(t("notifications.pushEnableFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function deleteVapid() {
    const confirmed = await confirm({
      title: t("profile.vapidDelete"),
      description: t("profile.vapidDeleteConfirm"),
      confirmLabel: t("profile.vapidDelete"),
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/push/delete-vapid", { method: "POST" });
      if (!res.ok) throw new Error("delete failed");
      setVapidKey(null);
      setVapidSubjectEmail(null);
      if (subscription) {
        await subscription.unsubscribe().catch(() => {});
        setSubscription(null);
      }
      setMessage(t("profile.vapidDeletedSuccess"));
    } catch {
      setError(t("notifications.pushDisableFailed"));
    } finally {
      setBusy(false);
    }
  }

  // The provider picked above, its address-shape placeholder (FinApp-style), and whether the
  // edited value matches it. A stored value comes back masked and is not re-validated.
  const selectedShoutrrr = SHOUTRRR_PROVIDERS.find((item) => item.key === shoutrrrProvider);
  const shoutrrrPlaceholder = selectedShoutrrr?.placeholder ?? SHOUTRRR_PROVIDERS[0].placeholder;
  const shoutrrrTrimmed = shoutrrrUrl.trim();
  const shoutrrrEditing = shoutrrrTrimmed !== "" && shoutrrrTrimmed !== MASK;
  const shoutrrrProblem = shoutrrrEditing
    ? shoutrrrUrlProblem(shoutrrrProvider, shoutrrrUrl)
    : null;
  const shoutrrrProblemMessage =
    shoutrrrProblem === "required"
      ? t("profile.shoutrrrProviderRequired")
      : shoutrrrProblem === "invalid"
        ? t("profile.shoutrrrInvalid")
        : shoutrrrProblem === "invalidProvider"
          ? t("profile.shoutrrrInvalidProvider", {
              provider: selectedShoutrrr?.label ?? shoutrrrProvider,
            })
          : null;

  function onShoutrrrChange(value: string) {
    setShoutrrrUrl(value);
    if (!shoutrrrProvider) {
      const detected = detectShoutrrrProvider(splitShoutrrrTargets(value)[0] ?? "");
      if (detected) setShoutrrrProvider(detected);
    }
  }

  /** Stores the field value (normalized per target); false when the save failed. */
  async function persistShoutrrr(): Promise<boolean> {
    setError(null);
    setMessage(null);
    const normalized = splitShoutrrrTargets(shoutrrrUrl).map(normalizeShoutrrrUrl).join("\n");
    try {
      const res = await fetch("/api/profile/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shoutrrrUrl: normalized || null }),
      });
      if (!res.ok) throw new Error("save failed");
      setShoutrrrUrl(normalized);
      setShoutrrrSaved(normalized !== "");
      setMessage(t("common.saved"));
      return true;
    } catch {
      setError(t("common.genericError"));
      return false;
    }
  }

  async function saveShoutrrr() {
    if (shoutrrrProblem) return;
    setBusy(true);
    try {
      await persistShoutrrr();
    } finally {
      setBusy(false);
    }
  }

  async function disableShoutrrr() {
    const ok = await confirm({
      title: t("profile.shoutrrrDisable"),
      description: t("profile.shoutrrrDisableConfirm"),
      confirmLabel: t("profile.shoutrrrDisable"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/profile/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shoutrrrUrl: null }),
      });
      if (!res.ok) throw new Error("disable failed");
      setShoutrrrUrl("");
      setShoutrrrProvider("");
      setShoutrrrSaved(false);
      setMessage(t("profile.shoutrrrDisabledMsg"));
    } catch {
      setError(t("common.genericError"));
    } finally {
      setBusy(false);
    }
  }

  async function sendTestShoutrrr() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      // Test what is written in the field now: persist an edited value first, as in FinApp.
      if (shoutrrrEditing) {
        if (shoutrrrProblem) {
          setError(shoutrrrProblemMessage);
          return;
        }
        if (!(await persistShoutrrr())) return;
      }
      const res = await fetch("/api/push/send-test-shoutrrr", { method: "POST" });
      if (!res.ok) throw new Error("test-shoutrrr failed");
      setMessage(t("profile.shoutrrrTestSent"));
    } catch {
      setError(t("profile.shoutrrrTestFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold font-serif text-lg">{t("profile.pushTitle")}</h2>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm">{t("profile.pushCardTitle")}</p>
          <p className="text-base-content/60 text-xs">{t("profile.pushCardDesc")}</p>
        </div>
        {!supported ? (
          <span className="text-base-content/60 text-sm">{t("profile.pushUnsupported")}</span>
        ) : subscription ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => void sendTestPush()}
            >
              <Send className="size-4" />
              {t("profile.pushTest")}
            </button>
            <button
              type="button"
              className="btn btn-error btn-sm"
              disabled={busy}
              onClick={() => void disablePush()}
            >
              {t("profile.pushDisable")}
            </button>
          </div>
        ) : !vapidKey ? (
          <span className="text-warning text-sm">{t("notifications.pushNotConfigured")}</span>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => void enablePush()}
          >
            {t("profile.pushEnable")}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
        <div>
          <p className="text-sm">{t("profile.vapidTitle")}</p>
          <p className="text-base-content/60 text-xs">{t("profile.vapidDesc")}</p>
        </div>
        <p className={vapidKey ? "text-success text-sm" : "text-warning text-sm"}>
          {vapidKey
            ? t("profile.vapidConfiguredFor", { email: vapidSubjectEmail || "-" })
            : t("profile.vapidNotConfigured")}
        </p>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-base-content/60">{t("profile.vapidEmail")}</span>
          <input
            className="input w-full max-w-sm"
            type="email"
            value={vapidEmail}
            onChange={(event) => setVapidEmail(event.target.value)}
            placeholder="name@example.com"
          />
        </label>
        <p className="text-base-content/60 text-xs">{t("profile.vapidEmailHint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy || !vapidEmail.trim()}
            onClick={() => void generateVapid()}
          >
            {vapidKey ? t("profile.vapidRegenerate") : t("profile.vapidGenerate")}
          </button>
          {vapidKey && (
            <button
              type="button"
              className="btn btn-error btn-sm"
              disabled={busy}
              onClick={() => void deleteVapid()}
            >
              {t("profile.vapidDelete")}
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => void sendTestBell()}
          >
            <Bell className="size-4" />
            {t("profile.bellTest")}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
        <div>
          <p className="text-sm">{t("profile.shoutrrrCardTitle")}</p>
          <p className="text-base-content/60 text-xs">{t("profile.shoutrrrDesc")}</p>
        </div>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-base-content/60">{t("profile.shoutrrrProvider")}</span>
          <select
            className="select w-full max-w-sm"
            value={shoutrrrProvider}
            disabled={busy}
            onChange={(event) => setShoutrrrProvider(event.target.value)}
          >
            <option value="">{t("profile.shoutrrrProviderPlaceholder")}</option>
            {SHOUTRRR_PROVIDERS.map((provider) => (
              <option key={provider.key} value={provider.key}>
                {provider.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-base-content/60">{t("profile.shoutrrr")}</span>
          <input
            className="input w-full max-w-xl font-mono text-xs"
            value={shoutrrrUrl}
            onChange={(event) => onShoutrrrChange(event.target.value)}
            placeholder={shoutrrrPlaceholder}
            autoComplete="off"
          />
        </label>
        {shoutrrrProblemMessage && (
          <p role="alert" className="text-error text-xs">
            {shoutrrrProblemMessage}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {!shoutrrrSaved || shoutrrrEditing ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !shoutrrrTrimmed || Boolean(shoutrrrProblem)}
              onClick={() => void saveShoutrrr()}
            >
              {t("profile.shoutrrrSave")}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void sendTestShoutrrr()}
              >
                {t("profile.shoutrrrTest")}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => void disableShoutrrr()}
              >
                {t("profile.shoutrrrDisable")}
              </button>
            </>
          )}
          {selectedShoutrrr?.docsUrl && (
            <a
              className="link text-sm"
              href={selectedShoutrrr.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("profile.shoutrrrDocs")}
            </a>
          )}
        </div>
      </div>

      {message && (
        <p role="status" className="text-success text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-error text-sm">
          {error}
        </p>
      )}
    </section>
  );
}
