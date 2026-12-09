"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { t } from "@/lib/i18n";

const inputClass =
  "w-full rounded-md border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/30 dark:border-white/15 dark:bg-white/5 dark:focus:border-white/40";
const buttonClass =
  "w-full rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";

export function LoginForm({
  next,
  showRegisterLink,
}: {
  next?: string;
  showRegisterLink: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const { error: authError } = await authClient.signIn.email(
      { email, password },
      { onError: (ctx) => setError(ctx.error.message || t("common.genericError")) },
    );
    setPending(false);
    if (!authError) {
      router.replace(next || "/");
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("login.title")}</h1>
      <p className="-mt-2 text-sm opacity-60">{t("login.subtitle")}</p>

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
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <button className={buttonClass} type="submit" disabled={pending}>
        {pending ? t("login.pending") : t("login.submit")}
      </button>

      {showRegisterLink && (
        <p className="text-sm opacity-60">
          {t("login.noAccount")}{" "}
          <Link className="underline" href="/register">
            {t("login.toRegister")}
          </Link>
        </p>
      )}
    </form>
  );
}
