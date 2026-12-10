"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

type RegistrationMode = "open" | "invite" | "closed";

const inputClass = "input w-full";
const buttonClass = "btn btn-primary w-full";

export function RegisterForm({
  mode,
  next,
  bootstrap,
}: {
  mode: RegistrationMode;
  next?: string;
  bootstrap: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (mode === "closed") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-semibold font-serif text-xl">{t("register.title")}</h1>
        <p className="text-base-content/60 text-sm">{t("register.closed")}</p>
        <Link className="link text-sm" href="/sign-in">
          {t("register.toLogin")}
        </Link>
      </div>
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    // inviteCode is not declared in the better-auth schema; we pass it as a separate
    // request body field — the registration gate reads it from ctx.body before validation.
    const payload = {
      name,
      email,
      password,
      ...(mode === "invite" && !bootstrap ? { inviteCode } : {}),
    };
    const { error: authError } = await authClient.signUp.email(payload, {
      onError: (ctx) => setError(ctx.error.message || t("common.genericError")),
    });
    setPending(false);
    if (!authError) {
      router.replace(next || "/");
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="font-semibold font-serif text-xl">{t("register.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("register.subtitle")}</p>
      </div>

      {bootstrap && (
        <p className="rounded-field bg-base-200 p-3 text-sm">{t("register.bootstrapNote")}</p>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-base-content/60">{t("register.name")}</span>
        <input
          className={inputClass}
          type="text"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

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
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>

      {mode === "invite" && !bootstrap && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-base-content/60">{t("register.inviteCode")}</span>
          <input
            className={inputClass}
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
          />
        </label>
      )}

      {error && <p className="text-error text-sm">{error}</p>}

      <button className={buttonClass} type="submit" disabled={pending}>
        {pending ? t("register.pending") : t("register.submit")}
      </button>

      <p className="text-base-content/60 text-sm">
        {t("register.haveAccount")}{" "}
        <Link className="link" href="/sign-in">
          {t("register.toLogin")}
        </Link>
      </p>
    </form>
  );
}
