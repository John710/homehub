"use client";

/**
 * HomeHub — the per-source notification switches of the profile.
 *
 * Every source the watchers can raise (lib/notify-types.ts) gets a switch, grouped by area;
 * flipping one saves immediately (a single-type PATCH that merges server-side) and the
 * server drops the muted sources in notifyUser, across all channels. Absent means on, so a
 * source added later rings until the owner turns it off here.
 */

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  HA_UNAVAILABLE_ALL_KEY,
  NOTIFICATION_GROUPS,
  NOTIFICATION_SOURCES,
  type NotificationPrefs,
} from "@/lib/notify-types";

export function NotificationPrefsSection() {
  const t = useTranslations();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/profile/notifications");
        const data = (await res.json()) as { notificationPrefs?: NotificationPrefs };
        if (active) setPrefs(data.notificationPrefs ?? {});
      } catch {
        if (active) setError(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function toggle(type: string, enabled: boolean) {
    const previous = prefs;
    setError(false);
    setPrefs((current) => ({ ...(current ?? {}), [type]: enabled }));
    try {
      const res = await fetch("/api/profile/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ notificationPrefs: { [type]: enabled } }),
      });
      if (!res.ok) throw new Error("save failed");
    } catch {
      setPrefs(previous);
      setError(true);
    }
  }

  if (prefs === null && !error) return null;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-semibold text-lg">{t("profile.notificationsPrefsTitle")}</h2>
        <p className="text-base-content/60 text-sm">{t("profile.notificationsPrefsHint")}</p>
      </div>

      {NOTIFICATION_GROUPS.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <h3 className="font-medium text-base-content/60 text-xs uppercase tracking-wide">
            {t(group.labelKey)}
          </h3>
          <ul className="flex flex-col">
            {NOTIFICATION_SOURCES.filter((entry) => entry.group === group.id).map((entry) => (
              <li key={entry.type} className="flex items-center gap-3 rounded-field px-1 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{t(entry.labelKey)}</p>
                  <p className="text-base-content/55 text-xs">{t(entry.hintKey)}</p>
                </div>
                <input
                  type="checkbox"
                  className="toggle toggle-primary toggle-sm shrink-0"
                  checked={prefs?.[entry.type] !== false}
                  onChange={(event) => void toggle(entry.type, event.target.checked)}
                  aria-label={t(entry.labelKey)}
                />
              </li>
            ))}
            {group.id === "homeassistant" && (
              <li className="flex items-center gap-3 rounded-field px-1 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{t("profile.haUnavailableAll")}</p>
                  <p className="text-base-content/55 text-xs">
                    {t("profile.haUnavailableAllHint")}
                  </p>
                </div>
                <input
                  type="checkbox"
                  className="toggle toggle-primary toggle-sm shrink-0"
                  checked={prefs?.[HA_UNAVAILABLE_ALL_KEY] === true}
                  onChange={(event) => void toggle(HA_UNAVAILABLE_ALL_KEY, event.target.checked)}
                  aria-label={t("profile.haUnavailableAll")}
                />
              </li>
            )}
          </ul>
        </div>
      ))}

      {error && (
        <p role="alert" className="text-error text-sm">
          {t("common.genericError")}
        </p>
      )}
    </section>
  );
}
