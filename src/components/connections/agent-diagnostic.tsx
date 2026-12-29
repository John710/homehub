"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

export function AgentDiagnostic({ id }: { id: string }) {
  const t = useTranslations("connections.agentDiagnostic");
  const [result, setResult] = useState<string>();
  const [checking, setChecking] = useState(false);

  async function check() {
    setChecking(true);
    setResult(undefined);
    try {
      const request = await fetch(`/api/connections/${encodeURIComponent(id)}/diagnostic`, {
        cache: "no-store",
      });
      if (!request.ok) throw new Error();
      const { result } = (await request.json()) as { result: string };
      setResult(result);
    } catch {
      setResult("requestFailed");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="flex flex-col items-start">
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={checking}
        onClick={() => void check()}
      >
        {t(checking ? "checking" : "test")}
      </button>
      {result && (
        <p role="status" className="px-2 text-sm">
          {t(result)}
        </p>
      )}
    </div>
  );
}
