"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { t } from "@/lib/i18n";

type RegistrationMode = "open" | "invite" | "closed";

const inputClass =
  "w-full rounded-md border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/30 dark:border-white/15 dark:bg-white/5 dark:focus:border-white/40";
const buttonClass =
  "w-full rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";

export function RegisterForm({
  mode,
  next,
  bootstrap,
}: {
  mode: RegistrationMode;
  next?: string;
  bootstrap: boolean;
}) {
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
        <h1 className="text-xl font-semibold">{t("register.title")}</h1>
        <p className="text-sm opacity-60">{t("register.closed")}</p>
        <Link className="text-sm underline" href="/login">
          {t("register.toLogin")}
        </Link>
      </div>
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    // inviteCode не объявлен в схеме better-auth; передаём его отдельным полем
    // тела запроса — гейт регистрации читает его из ctx.body до валидации.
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
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("register.title")}</h1>
      <p className="-mt-2 text-sm opacity-60">{t("register.subtitle")}</p>

      {bootstrap && (
        <p className="rounded-md border border-black/10 bg-black/[.03] p-3 text-sm dark:border-white/15 dark:bg-white/[.06]">
          {t("register.bootstrapNote")}
        </p>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span>{t("register.name")}</span>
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
        <span>{t("common.email")}</span>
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
        <span>{t("common.password")}</span>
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
          <span>{t("register.inviteCode")}</span>
          <input
            className={inputClass}
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
          />
        </label>
      )}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <button className={buttonClass} type="submit" disabled={pending}>
        {pending ? t("register.pending") : t("register.submit")}
      </button>

      <p className="text-sm opacity-60">
        {t("register.haveAccount")}{" "}
        <Link className="underline" href="/login">
          {t("register.toLogin")}
        </Link>
      </p>
    </form>
  );
}
