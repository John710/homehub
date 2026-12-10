"use client";

/**
 * HomeHub — the "finapp" widget.
 *
 * Two modes: the summary (the blocks the owner chose — balance, the month, the top categories, the
 * budgets, the debts, the upcoming payments) and a small form that adds a transaction. Everything
 * goes through /api/proxy with the connection, so the finapp API token stays on the server.
 */

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { FINAPP_METRICS, type FinappMetric } from "@/lib/widgets";

interface FinappSummary {
  base_currency: string;
  total_balance: number;
  month: { income: number; expense: number; net: number };
  accounts: Array<{ id: number; name: string; currency: string; balance: number }>;
  top_categories: Array<{ id: number; name: string; color: string | null; amount: number }>;
  budgets: Array<{
    id: number;
    name: string | null;
    color: string | null;
    limit: number;
    spent: number;
    percent: number;
  }>;
  debts: {
    owed: number;
    lent: number;
    count: number;
    next: Array<{ id: number; name: string; type: string; date: string; amount: number }>;
  };
  upcoming: Array<{ id: string; name: string; date: string; amount: number; type: string }>;
}

interface CategoryOption {
  id: number;
  name: string;
  type: string;
}

const POLL_MS = 5 * 60_000;

/** A call to finapp through the connection's proxy. */
async function throughProxy<T>(
  connectionId: string,
  path: string,
  method: "GET" | "POST" = "GET",
  body?: unknown,
): Promise<T> {
  const res = await fetch("/api/proxy", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      connectionId,
      path,
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  });
  const data = (await res.json()) as { status?: number; text?: string; message?: string };
  if (!res.ok) throw new Error(data.message ?? "error");
  const status = typeof data.status === "number" ? data.status : 200;
  if (status >= 400) throw new Error(`HTTP ${status}`);
  return JSON.parse(String(data.text ?? "{}")) as T;
}

export function FinappWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const mode = config.mode === "add" ? "add" : "summary";
  const title = typeof config.title === "string" ? config.title : "";
  const chosen = useMemo(
    () =>
      new Set<FinappMetric>(
        (Array.isArray(config.metrics) ? config.metrics : FINAPP_METRICS).filter(
          (metric): metric is FinappMetric =>
            (FINAPP_METRICS as readonly string[]).includes(String(metric)),
        ),
      ),
    [config.metrics],
  );

  const [data, setData] = useState<FinappSummary | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  // The form
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!connectionId) {
      setData(null);
      return;
    }
    try {
      const answer = await throughProxy<FinappSummary>(
        connectionId,
        "/api/v1/integrations/summary",
      );
      setData(answer);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [connectionId]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  // The form needs the category list, which the summary does not carry.
  useEffect(() => {
    if (mode !== "add" || !connectionId) return;
    let active = true;
    void (async () => {
      try {
        const list = await throughProxy<CategoryOption[]>(connectionId, "/api/v1/categories");
        if (active) setCategories(Array.isArray(list) ? list : []);
      } catch {
        if (active) setCategories([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [mode, connectionId]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await throughProxy(connectionId, "/api/v1/integrations/transactions", "POST", {
        account_id: Number(accountId),
        category_id: categoryId ? Number(categoryId) : null,
        amount: Number(amount),
        type: kind,
        note: note.trim() || undefined,
      });
      setAmount("");
      setNote("");
      setSaved(true);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!connectionId) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("finapp.noConnection")}
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("finapp.unreachable")}
      </div>
    );
  }

  const currency = data?.base_currency ?? "USD";
  const money = (value: number | undefined) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency }).format(Number(value ?? 0));

  // ── The small form that adds a transaction ─────────────────────────────────────────────────
  if (mode === "add") {
    const options = categories.filter((category) => category.type === kind);
    return (
      <form onSubmit={submit} className="flex h-full flex-col gap-1.5 overflow-auto p-1">
        <span className="truncate font-medium text-base-content/60 text-xs uppercase tracking-wide">
          {title || t("finapp.addTitle")}
        </span>
        <div className="flex gap-1.5">
          <select
            className="select select-sm flex-1"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value === "income" ? "income" : "expense");
              setCategoryId("");
            }}
          >
            <option value="expense">{t("finapp.expense")}</option>
            <option value="income">{t("finapp.income")}</option>
          </select>
          <input
            className="input input-sm w-24"
            type="number"
            step="0.01"
            min="0"
            placeholder={t("finapp.amount")}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </div>
        <select
          className="select select-sm w-full"
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
          required
        >
          <option value="">{t("finapp.account")}</option>
          {(data?.accounts ?? []).map((account) => (
            <option key={account.id} value={account.id}>
              {account.name} · {money(account.balance)}
            </option>
          ))}
        </select>
        <select
          className="select select-sm w-full"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="">{t("finapp.noCategory")}</option>
          {options.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <input
          className="input input-sm w-full"
          placeholder={t("finapp.note")}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={saving || !amount || !accountId}
        >
          <Plus className="size-4" />
          {saved ? t("finapp.added") : t("finapp.add")}
        </button>
        {error && <span className="truncate text-error text-xs">{error}</span>}
      </form>
    );
  }

  // ── The summary ────────────────────────────────────────────────────────────────────────────
  if (!data) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("finapp.loading")}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-1">
      {title && (
        <span className="truncate font-medium text-base-content/60 text-xs uppercase tracking-wide">
          {title}
        </span>
      )}

      {chosen.has("balance") && (
        <span className="font-semibold text-2xl tabular-nums leading-none">
          {money(data.total_balance)}
        </span>
      )}

      {chosen.has("month") && (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
          <span className="text-success">+{money(data.month.income)}</span>
          <span className="text-error">−{money(data.month.expense)}</span>
          <span className="text-base-content/60">
            {t("finapp.net")}: {money(data.month.net)}
          </span>
        </div>
      )}

      {chosen.has("categories") && data.top_categories.length > 0 && (
        <ul className="flex flex-col gap-0.5">
          {data.top_categories.slice(0, 5).map((category) => (
            <li key={category.id} className="flex items-center gap-2 text-xs">
              <span
                className="inline-block size-2 shrink-0 rounded-full"
                style={{ backgroundColor: category.color ?? "currentColor" }}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate">{category.name}</span>
              <span className="shrink-0 tabular-nums">{money(category.amount)}</span>
            </li>
          ))}
        </ul>
      )}

      {chosen.has("budgets") && data.budgets.length > 0 && (
        <ul className="flex flex-col gap-1">
          {data.budgets.slice(0, 4).map((budget) => (
            <li key={budget.id} className="flex flex-col gap-0.5">
              <span className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate">{budget.name ?? t("finapp.budget")}</span>
                <span className="shrink-0 tabular-nums">
                  {money(budget.spent)} / {money(budget.limit)}
                </span>
              </span>
              <span className="h-1 w-full overflow-hidden rounded-full bg-base-300">
                <span
                  className={`block h-full ${budget.percent >= 100 ? "bg-error" : budget.percent >= 80 ? "bg-warning" : "bg-success"}`}
                  style={{ width: `${Math.min(100, budget.percent)}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}

      {chosen.has("debts") && (
        <div className="flex flex-col gap-0.5 text-xs">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-base-content/60">{t("finapp.owed")}</span>
            <span className="shrink-0 tabular-nums">{money(data.debts.owed)}</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-base-content/60">{t("finapp.lent")}</span>
            <span className="shrink-0 tabular-nums">{money(data.debts.lent)}</span>
          </span>
        </div>
      )}

      {chosen.has("upcoming") && data.upcoming.length > 0 && (
        <ul className="flex flex-col gap-0.5">
          {data.upcoming.slice(0, 5).map((item) => (
            <li key={item.id} className="flex items-center gap-2 text-xs">
              <Tooltip label={item.date} className="min-w-0 flex-1">
                <span className="block truncate">{item.name}</span>
              </Tooltip>
              <span className="shrink-0 text-base-content/60">{item.date.slice(5)}</span>
              <span className="shrink-0 tabular-nums">{money(item.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
