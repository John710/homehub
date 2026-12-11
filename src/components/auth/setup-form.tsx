"use client";

/**
 * HomeHub — the first-run form: creates the administrator account.
 *
 * better-auth signs the person up and signs them in at once, so after the account exists the form
 * moves to the dashboard. The page itself closes for good once any user exists.
 */

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { OidcButton } from "./oidc-button";

const inputClass = "input w-full";
const buttonClass = "btn btn-primary w-full";
const labelClass = "flex flex-col gap-1 text-sm";
const labelTextClass = "text-base-content/60";

export function SetupForm({
  oidcProviderName,
  oidcFailed = false,
}: {
  /** Set when an identity provider is configured; the first OIDC sign-in becomes the administrator. */
  oidcProviderName?: string;
  /** The OIDC round trip bounced back with an error. */
  oidcFailed?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(() =>
    oidcFailed ? t("login.oidcFailed") : null,
  );
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== repeat) {
      setError(t("validation.passwordsDiffer"));
      return;
    }
    setError(null);
    setPending(true);
    const { error: authError } = await authClient.signUp.email(
      { name, email, password },
      { onError: (ctx) => setError(authErrorMessage(ctx.error, t)) },
    );
    setPending(false);
    if (!authError) {
      router.replace("/");
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="font-semibold font-serif text-xl">{t("setup.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("setup.subtitle")}</p>
      </div>

      {oidcProviderName && (
        <OidcButton
          providerName={oidcProviderName}
          errorPath="/setup"
          onError={() => setError(t("login.oidcFailed"))}
        />
      )}

      <label className={labelClass}>
        <span className={labelTextClass}>{t("setup.name")}</span>
        <input
          className={inputClass}
          type="text"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <label className={labelClass}>
        <span className={labelTextClass}>{t("setup.email")}</span>
        <input
          className={inputClass}
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>

      <label className={labelClass}>
        <span className={labelTextClass}>{t("setup.password")}</span>
        <input
          className={inputClass}
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>

      <label className={labelClass}>
        <span className={labelTextClass}>{t("setup.passwordConfirm")}</span>
        <input
          className={inputClass}
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
      </label>

      {error && <p className="text-error text-sm">{error}</p>}

      <button className={buttonClass} type="submit" disabled={pending}>
        {pending ? t("setup.pending") : t("setup.submit")}
      </button>
    </form>
  );
}
