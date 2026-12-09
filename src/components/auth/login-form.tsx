"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/providers/i18n-provider";
import { authClient } from "@/lib/auth-client";

const inputClass = "input w-full";
const buttonClass = "btn btn-primary w-full";

export function LoginForm({
  next,
  showRegisterLink,
}: {
  next?: string;
  showRegisterLink: boolean;
}) {
  const t = useT();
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
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="font-semibold font-serif text-xl">{t("login.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("login.subtitle")}</p>
      </div>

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

      {showRegisterLink && (
        <p className="text-base-content/60 text-sm">
          {t("login.noAccount")}{" "}
          <Link className="link" href="/register">
            {t("login.toRegister")}
          </Link>
        </p>
      )}
    </form>
  );
}
