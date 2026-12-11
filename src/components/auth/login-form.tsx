"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { OidcButton } from "./oidc-button";

const inputClass = "input w-full";
const buttonClass = "btn btn-primary w-full";

export function LoginForm({
  next,
  oidcProviderName,
  oidcFailed = false,
}: {
  next?: string;
  /** Set when an identity provider is configured; shows the OIDC button. */
  oidcProviderName?: string;
  /** The OIDC round trip bounced back with an error. */
  oidcFailed?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() =>
    oidcFailed ? t("login.oidcFailed") : null,
  );
  const [pending, setPending] = useState(false);
  // Second-factor challenge after a correct password (twoFactor plugin):
  // the credential sign-in succeeded but no session exists yet.
  const [challenge, setChallenge] = useState(false);
  const [backupMode, setBackupMode] = useState(false);
  const [code, setCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(true);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    let challenged = false;
    const { error: authError } = await authClient.signIn.email(
      { email, password },
      {
        onSuccess: (ctx) => {
          if (ctx.data.twoFactorRedirect) {
            challenged = true;
            setChallenge(true);
            setPending(false);
          }
        },
        onError: (ctx) => setError(authErrorMessage(ctx.error, t)),
      },
    );
    setPending(false);
    if (!authError && !challenged) {
      router.replace(next || "/");
      router.refresh();
    }
  }

  async function onChallenge(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const result = backupMode
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice });
    setPending(false);
    if (result.error) {
      setError(t("login.twoFactorFailed"));
      return;
    }
    router.replace(next || "/");
    router.refresh();
  }

  if (challenge) {
    return (
      <form onSubmit={onChallenge} className="flex flex-col gap-4">
        <div>
          <h1 className="font-semibold font-serif text-xl">{t("login.twoFactorTitle")}</h1>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-base-content/60">
            {backupMode ? t("login.twoFactorBackupCode") : t("login.twoFactorCode")}
          </span>
          <input
            className={inputClass}
            inputMode={backupMode ? "text" : "numeric"}
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="checkbox checkbox-primary checkbox-sm"
            checked={trustDevice}
            onChange={(e) => setTrustDevice(e.target.checked)}
          />
          {t("login.twoFactorTrustDevice")}
        </label>
        {error && <p className="text-error text-sm">{error}</p>}
        <button className={buttonClass} type="submit" disabled={pending}>
          {t("login.twoFactorVerify")}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm self-start"
          onClick={() => {
            setBackupMode((v) => !v);
            setCode("");
            setError(null);
          }}
        >
          {backupMode ? t("login.twoFactorUseCode") : t("login.twoFactorUseBackup")}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="font-semibold font-serif text-xl">{t("login.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("login.subtitle")}</p>
      </div>

      {oidcProviderName && (
        <OidcButton
          providerName={oidcProviderName}
          callbackPath={next}
          errorPath="/sign-in"
          onError={() => setError(t("login.oidcFailed"))}
        />
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-base-content/60">{t("common.email")}</span>
        <input
          className={inputClass}
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-base-content/60">{t("common.password")}</span>
        <input
          className={inputClass}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>

      {error && <p className="text-error text-sm">{error}</p>}

      <button className={buttonClass} type="submit" disabled={pending}>
        {pending ? t("login.pending") : t("login.submit")}
      </button>
    </form>
  );
}
