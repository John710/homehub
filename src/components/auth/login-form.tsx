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

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const { error: authError } = await authClient.signIn.email(
      { email, password },
      { onError: (ctx) => setError(authErrorMessage(ctx.error, t)) },
    );
    setPending(false);
    if (!authError) {
      router.replace(next || "/");
      router.refresh();
    }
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
