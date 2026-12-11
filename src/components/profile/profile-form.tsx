"use client";

/**
 * HomeHub — name, avatar and password of the signed-in user.
 *
 * The name goes through better-auth updateUser, the avatar through /api/profile/avatar,
 * the password through changePassword (the current one is required). Other sessions are ended
 * when the password changes.
 */

import { Check, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { LinkedAccountSection } from "./linked-account";
import { NotificationPrefsSection } from "./notification-prefs-section";
import { PushSection } from "./push-section";
import { SessionsSection } from "./sessions-section";
import { TwoFactorSection } from "./two-factor-section";

const PASSWORD_MIN = 8;

export function ProfileForm({
  name,
  email,
  roleLabel,
  image,
  hasPassword,
  oidcProviderName,
  oidcLinkedAccountId,
  twoFactorEnabled,
}: {
  name: string;
  /** The account email, shown read-only (identity comes from sign-in, not from a form). */
  email: string;
  /** The localized role label, shown read-only. */
  roleLabel: string;
  image?: string | null;
  /** False for provider-only accounts: there is no local password to change. */
  hasPassword: boolean;
  /** Set when an identity provider is configured. */
  oidcProviderName?: string;
  /** The linked provider account row id, when linked. */
  oidcLinkedAccountId?: string;
  twoFactorEnabled: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  function onProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newName = String(form.get("name") ?? "").trim();

    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await authClient.updateUser({ name: newName });
      if (result.error) {
        setError(t("profile.saveFailed"));
        return;
      }
      setMessage(t("common.saved"));
      router.refresh();
    });
  }

  function onAvatar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    setError(null);
    setMessage(null);
    startTransition(async () => {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/profile/avatar", { method: "POST", body });
      if (!res.ok) {
        setError(t("profile.saveFailed"));
        return;
      }
      if (fileRef.current) fileRef.current.value = "";
      setMessage(t("common.saved"));
      router.refresh();
    });
  }

  function onPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const current = String(form.get("currentPassword") ?? "");
    const password = String(form.get("newPassword") ?? "");
    const repeat = String(form.get("newPasswordRepeat") ?? "");

    if (password !== repeat) {
      setError(t("validation.passwordsDiffer"));
      return;
    }

    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await authClient.changePassword({
        currentPassword: current,
        newPassword: password,
        revokeOtherSessions: true,
      });
      if (result.error) {
        setError(t("profile.passwordFailed"));
        return;
      }
      formElement.reset();
      setMessage(t("profile.passwordChanged"));
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
        <h2 className="font-semibold font-serif text-lg">{t("profile.details")}</h2>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-base-content/60">{t("profile.email")}</span>
          <input className="input w-full max-w-xs" value={email} disabled />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-base-content/60">{t("profile.role")}</span>
          <input className="input w-full max-w-xs" value={roleLabel} disabled />
        </label>
        <form onSubmit={onAvatar} className="flex flex-wrap items-end gap-4">
          <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-base-200 text-base-content/60">
            {image ? (
              // biome-ignore lint/performance/noImgElement: our own route serves the avatar
              <img src={image} alt={name} className="size-16 object-cover" />
            ) : (
              <UserRound className="size-7" aria-hidden="true" />
            )}
          </span>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-base-content/60">
              {t("profile.avatar")} · {t("profile.avatarHint")}
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="file-input file-input-sm w-full max-w-xs"
            />
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
            {t("profile.uploadAvatar")}
          </button>
        </form>

        <form onSubmit={onProfile} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-base-content/60">{t("profile.name")}</span>
            <input name="name" defaultValue={name} required className="input w-full max-w-sm" />
          </label>
          <button type="submit" className="btn btn-primary self-start" disabled={pending}>
            {t("common.save")}
          </button>
        </form>
      </section>

      {hasPassword ? (
        <section className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
          <h2 className="font-semibold font-serif text-lg">{t("profile.password")}</h2>
          <form onSubmit={onPassword} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-base-content/60">{t("profile.currentPassword")}</span>
              <input
                name="currentPassword"
                type="password"
                required
                className="input w-full max-w-sm"
                autoComplete="current-password"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-base-content/60">{t("profile.newPassword")}</span>
              <input
                name="newPassword"
                type="password"
                required
                minLength={PASSWORD_MIN}
                className="input w-full max-w-sm"
                autoComplete="new-password"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-base-content/60">{t("profile.passwordConfirm")}</span>
              <input
                name="newPasswordRepeat"
                type="password"
                required
                minLength={PASSWORD_MIN}
                className="input w-full max-w-sm"
                autoComplete="new-password"
              />
            </label>
            <button type="submit" className="btn btn-primary self-start" disabled={pending}>
              {t("profile.changePassword")}
            </button>
          </form>
        </section>
      ) : (
        <section className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
          <h2 className="font-semibold font-serif text-lg">{t("profile.password")}</h2>
          <p className="text-sm text-base-content/70">
            {t("profile.passwordManagedByProvider", { provider: oidcProviderName ?? "OIDC" })}
          </p>
        </section>
      )}

      {oidcProviderName && (
        <LinkedAccountSection
          providerName={oidcProviderName}
          linkedAccountId={oidcLinkedAccountId}
          hasPassword={hasPassword}
        />
      )}

      <SessionsSection />

      <TwoFactorSection enabled={twoFactorEnabled} hasPassword={hasPassword} />

      <PushSection />

      <NotificationPrefsSection />

      {message && (
        <p role="status" className="flex items-center gap-1 text-success text-sm">
          <Check className="size-4" />
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-error text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
