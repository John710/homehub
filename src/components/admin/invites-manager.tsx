"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { ACCOUNT_EMAIL_MAX } from "@/lib/account-login";
import type { InviteSummary } from "@/lib/invites";

const inputClass = "input w-full";
const selectClass = "select w-full";
const labelClass = "flex flex-col gap-1 text-sm";
const labelTextClass = "text-base-content/60";
const buttonClass = "btn btn-primary";
const ghostButtonClass = "btn btn-ghost btn-sm";

const STATUS_LABELS = {
  active: "invites.statusActive",
  used: "invites.statusUsed",
  expired: "invites.statusExpired",
} as const;

const STATUS_BADGE: Record<InviteSummary["status"], string> = {
  active: "badge badge-success",
  used: "badge badge-ghost",
  expired: "badge badge-warning",
};

export function InvitesManager({ initialInvites }: { initialInvites: InviteSummary[] }) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [invites, setInvites] = useState(initialInvites);
  const [role, setRole] = useState("user");
  const [days, setDays] = useState("0");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The invite link is absolute, so it needs the origin, which is known only in the browser.
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  function inviteLink(code: string): string {
    return `${origin}/invite/${code}`;
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = new FormData(form).get("email");
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role, expiresInDays: Number(days) || 0 }),
      });
      if (!res.ok) throw new Error("request failed");
      const { invite } = (await res.json()) as { invite: InviteSummary };
      setInvites((prev) => [invite, ...prev]);
      form.reset();
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    if (!(await confirm({ description: t("invites.confirmDelete"), danger: true }))) return;
    const res = await fetch(`/api/invites?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) return;
    setInvites((prev) => prev.filter((i) => i.id !== id));
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={create}
        className="flex flex-wrap items-end gap-3 rounded-box border border-base-300 bg-base-100 p-4"
      >
        <label className={labelClass}>
          <span className={labelTextClass}>{t("suiteAuth.email")}</span>
          <input
            name="email"
            type="email"
            className={inputClass}
            maxLength={ACCOUNT_EMAIL_MAX}
            required
          />
        </label>
        <label className={`${labelClass} max-w-48`}>
          <span className={labelTextClass}>{t("invites.role")}</span>
          <select className={selectClass} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="user">{t("invites.roleUser")}</option>
            <option value="admin">{t("invites.roleAdmin")}</option>
          </select>
        </label>
        <label className={`${labelClass} max-w-56`}>
          <span className={labelTextClass}>{t("invites.expiresDays")}</span>
          <input
            className={inputClass}
            type="number"
            min={0}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </label>
        <button type="submit" className={buttonClass} disabled={pending}>
          {t("invites.create")}
        </button>
        {error && <p className="text-error text-sm">{error}</p>}
      </form>

      {invites.length === 0 ? (
        <p className="text-base-content/60 text-sm">{t("invites.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {invites.map((inv) => (
            <li
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-field border border-base-300 px-3 py-2"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <code className="truncate text-sm">{inviteLink(inv.code)}</code>
                {inv.email && <span className="break-all text-sm">{inv.email}</span>}
                <span className="flex items-center gap-2 text-base-content/60 text-xs">
                  {inv.role}
                  <span className={STATUS_BADGE[inv.status]}>{t(STATUS_LABELS[inv.status])}</span>
                </span>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  className={ghostButtonClass}
                  onClick={() => void navigator.clipboard.writeText(inviteLink(inv.code))}
                >
                  {t("invites.copyLink")}
                </button>
                <button
                  type="button"
                  className={`${ghostButtonClass} text-error`}
                  onClick={() => void remove(inv.id)}
                >
                  {t("invites.delete")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
