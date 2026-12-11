"use client";

/**
 * HomeHub — accepting an invitation.
 *
 * The invitee creates the account here and is signed in right after. The invite code travels in the
 * request body: the registration gate in lib/auth.ts reads it before better-auth validates the
 * payload, and the after-hook marks the invite used.
 */

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

const inputClass = "input w-full";
const buttonClass = "btn btn-primary w-full";
const labelClass = "flex flex-col gap-1 text-sm";
const labelTextClass = "text-base-content/60";

export function InviteForm({ code }: { code: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== repeat) {
      setError(t("validation.passwordsDiffer"));
      return;
    }
    setError(null);
    setPending(true);
    // inviteCode is not declared in the better-auth schema; we pass it as a separate request body
    // field — the registration gate reads it from ctx.body before validation.
    const payload = { name, email, password, inviteCode: code };
    const { error: authError } = await authClient.signUp.email(payload, {
      onError: (ctx) => setError(authErrorMessage(ctx.error, t)),
    });
    setPending(false);
    if (!authError) {
      router.replace("/");
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="font-semibold font-serif text-xl">{t("invite.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("invite.subtitle")}</p>
      </div>

      <label className={labelClass}>
        <span className={labelTextClass}>{t("invite.name")}</span>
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
        <span className={labelTextClass}>{t("invite.email")}</span>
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
        <span className={labelTextClass}>{t("invite.password")}</span>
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
        <span className={labelTextClass}>{t("invite.passwordConfirm")}</span>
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
        {pending ? t("invite.pending") : t("invite.submit")}
      </button>
    </form>
  );
}
