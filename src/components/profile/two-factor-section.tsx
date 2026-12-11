"use client";

/**
 * HomeHub — TOTP two-factor management (better-auth twoFactor plugin).
 *
 * Enabling returns a totpURI (shown as QR plus the raw secret for manual
 * entry) and one-time backup codes; the authenticator becomes active only
 * after a code verifies. Password sign-ins are then challenged; provider
 * (OIDC) sign-ins are not covered by the plugin and rely on the provider's
 * own login, which the hint text states plainly. Accounts without a
 * credential password manage 2FA passwordlessly (allowPasswordless).
 */

import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

export function TwoFactorSection({
  enabled: initiallyEnabled,
  hasPassword,
}: {
  enabled: boolean;
  hasPassword: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  const secret = totpUri ? new URL(totpUri).searchParams.get("secret") : null;

  function fail() {
    setError(true);
  }

  function onEnable(event: FormEvent) {
    event.preventDefault();
    setError(false);
    startTransition(async () => {
      const result = await authClient.twoFactor.enable(hasPassword ? { password } : {});
      const data = result.data;
      if (result.error || !data || data.method !== "totp") {
        fail();
        return;
      }
      const uri = data.totpURI;
      setTotpUri(uri);
      setBackupCodes(data.backupCodes ?? []);
      setQrDataUrl(await QRCode.toDataURL(uri, { margin: 1, width: 220 }));
    });
  }

  function onVerify(event: FormEvent) {
    event.preventDefault();
    setError(false);
    startTransition(async () => {
      const result = await authClient.twoFactor.verifyTotp({ code });
      if (result.error) {
        fail();
        return;
      }
      setEnabled(true);
      setTotpUri(null);
      setQrDataUrl(null);
      setCode("");
      setPassword("");
      router.refresh();
    });
  }

  function onDisable() {
    setError(false);
    startTransition(async () => {
      const result = await authClient.twoFactor.disable(hasPassword ? { password } : {});
      if (result.error) {
        fail();
        return;
      }
      setEnabled(false);
      setPassword("");
      router.refresh();
    });
  }

  function onRegenerate() {
    setError(false);
    startTransition(async () => {
      const result = await authClient.twoFactor.generateBackupCodes(
        hasPassword ? { password } : {},
      );
      if (result.error) {
        fail();
        return;
      }
      setBackupCodes(result.data?.backupCodes ?? []);
    });
  }

  async function onCopyCodes() {
    await navigator.clipboard.writeText(backupCodes.join("\n"));
    setCopied(true);
  }

  const backupList = backupCodes.length > 0 && (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-base-content/70">{t("profile.backupCodesHint")}</p>
      <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
        {backupCodes.map((backupCode) => (
          <li key={backupCode} className="rounded bg-base-200 px-2 py-1">
            {backupCode}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-ghost btn-sm self-start" onClick={onCopyCodes}>
        {copied ? t("profile.copied") : t("invites.copy")}
      </button>
    </div>
  );

  return (
    <section className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
      <h2 className="font-semibold font-serif text-lg">{t("profile.twoFactor")}</h2>
      <p className="text-sm text-base-content/70">{t("profile.twoFactorHint")}</p>

      {enabled ? (
        <>
          <p className="text-sm text-success">{t("profile.twoFactorEnabled")}</p>
          {backupList}
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => e.preventDefault()}>
            {hasPassword && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-base-content/60">{t("profile.twoFactorPassword")}</span>
                <input
                  type="password"
                  className="input input-sm w-full max-w-xs"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={pending}
              onClick={onRegenerate}
            >
              {t("profile.regenerateBackupCodes")}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-error btn-sm"
              disabled={pending}
              onClick={onDisable}
            >
              {t("profile.disableTwoFactor")}
            </button>
          </form>
        </>
      ) : totpUri ? (
        <>
          <p className="text-sm text-base-content/70">{t("profile.scanQr")}</p>
          {qrDataUrl && (
            // biome-ignore lint/performance/noImgElement: locally generated QR data URL
            <img
              src={qrDataUrl}
              alt="otpauth QR"
              className="size-44 self-start rounded bg-white p-1"
            />
          )}
          {secret && <code className="break-all font-mono text-sm">{secret}</code>}
          {backupList}
          <form className="flex flex-wrap items-end gap-2" onSubmit={onVerify}>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-base-content/60">{t("profile.verifyCode")}</span>
              <input
                className="input input-sm w-full max-w-40"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
              {t("profile.verifyAndEnable")}
            </button>
          </form>
        </>
      ) : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={onEnable}>
          {hasPassword && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-base-content/60">{t("profile.twoFactorPassword")}</span>
              <input
                type="password"
                className="input input-sm w-full max-w-xs"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          <button type="submit" className="btn btn-outline btn-sm" disabled={pending}>
            {t("profile.enableTwoFactor")}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-error text-sm">
          {t("profile.twoFactorFailed")}
        </p>
      )}
    </section>
  );
}
