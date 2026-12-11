"use client";

/**
 * HomeHub — the caller's active sessions, as in FinApp's profile.
 *
 * Lists every sign-in session (created, expires, the current one badged) with a terminate
 * button per other session and a "terminate all others" action, over /api/profile/sessions.
 */

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface SessionRow {
  id: string;
  createdAt: number;
  expiresAt: number;
  isCurrent: boolean;
}

export function SessionsSection() {
  const t = useTranslations();
  const locale = useLocale();
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/profile/sessions");
      const data = (await res.json()) as { sessions?: SessionRow[] };
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function formatDate(ms: number): string {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  }

  async function terminate(id: string) {
    setError(false);
    setMessage(null);
    try {
      const res = await fetch(`/api/profile/sessions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("terminate failed");
      await load();
      setMessage(t("profile.sessionsTerminated"));
    } catch {
      setError(true);
    }
  }

  async function terminateOthers() {
    setError(false);
    setMessage(null);
    try {
      const res = await fetch("/api/profile/sessions/terminate-others", { method: "POST" });
      if (!res.ok) throw new Error("terminate failed");
      await load();
      setMessage(t("profile.sessionsTerminated"));
    } catch {
      setError(true);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold font-serif text-lg">{t("profile.sessionsTitle")}</h2>
          <p className="text-base-content/60 text-sm">{t("profile.sessionsDesc")}</p>
        </div>
        {sessions && sessions.length > 1 && (
          <button
            type="button"
            className="btn btn-error btn-sm"
            onClick={() => void terminateOthers()}
          >
            {t("profile.sessionsTerminateAll")}
          </button>
        )}
      </div>

      {sessions === null ? (
        <WidgetSkeleton rows={2} />
      ) : sessions.length === 0 ? (
        <p className="text-base-content/60 text-sm">{t("profile.sessionsEmpty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-base-300 rounded-box border border-base-300 bg-base-100">
          {sessions.map((session) => (
            <li key={session.id} className="flex items-center gap-2 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm">{formatDate(session.createdAt)}</span>
                  {session.isCurrent && (
                    <span className="badge badge-primary badge-sm">
                      {t("profile.sessionsCurrent")}
                    </span>
                  )}
                </span>
                <span className="block text-base-content/60 text-xs">
                  {t("profile.sessionsExpires")}: {formatDate(session.expiresAt)}
                </span>
              </span>
              {!session.isCurrent && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void terminate(session.id)}
                >
                  {t("profile.sessionsTerminate")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {message && (
        <p role="status" className="text-success text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-error text-sm">
          {t("common.genericError")}
        </p>
      )}
    </section>
  );
}
