"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/providers/i18n-provider";
import { authClient } from "@/lib/auth-client";

export function ProfileForm({ initialName }: { initialName: string }) {
  const t = useT();
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setSaved(false);
    setError(null);
    try {
      const { error: updateError } = await authClient.updateUser({ name });
      if (updateError) throw new Error("request failed");
      setSaved(true);
      router.refresh();
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-base-content/60">{t("profile.name")}</span>
        <input
          className="input w-full max-w-sm"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          required
        />
      </label>
      {error && <p className="text-error text-sm">{error}</p>}
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {t("profile.save")}
        </button>
        {saved && <span className="text-success text-sm">{t("profile.saved")}</span>}
      </div>
    </form>
  );
}
