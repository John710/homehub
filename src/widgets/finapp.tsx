"use client";

/**
 * HomeHub — the "finapp" widget.
 *
 * Two modes: the summary (the blocks the owner chose — balance, the month, the top categories, the
 * budgets, the debts, the upcoming payments) and a small form that adds a transaction. Everything
 * goes through /api/proxy with the connection, so the finapp API token stays on the server.
 *
 * The summary is laid out like the other data widgets: a branded header, a balance hero card and
 * the chosen blocks as small cards and lists, so a block reads the same at any widget size.
 */

import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  Check,
  CloudOff,
  PiggyBank,
  Plus,
  Scale,
  Tag,
  Wallet,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { matchServiceIcon } from "@/lib/service-icons";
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

/** The widget header: the finapp mark in a tinted tile and the widget title. */
function BrandHeader({ title }: { title: string }) {
  const icon = matchServiceIcon("finapp");
  return (
    <div className="flex items-center gap-2 px-0.5">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-field bg-primary/10">
        {icon ? (
          // biome-ignore lint/performance/noImgElement: our own route serves the icon
          <img src={icon} alt="" className="size-4" />
        ) : (
          <Wallet className="size-4 text-primary" />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium text-sm">{title}</span>
    </div>
  );
}

/** A block caption: a small icon and the block name in uppercase, as in the other widgets. */
function SectionHeader({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h3 className="flex items-center gap-1.5 px-0.5 font-medium text-[11px] text-base-content/60 uppercase tracking-wide">
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{children}</span>
    </h3>
  );
}

/** A quiet centered state (no connection, unreachable): muted icon tile over the message. */
function StateMessage({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-base-200 text-base-content/45">
        {icon}
      </span>
      <span className="text-base-content/60 text-sm">{children}</span>
    </div>
  );
}

/** A small money card (month income/expense, debts): an icon tile, a label and the amount. */
function MoneyCard({
  label,
  value,
  icon,
  tileClass,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  tileClass: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="flex items-center gap-1.5">
        <span
          className={`flex size-5 shrink-0 items-center justify-center rounded-field ${tileClass}`}
        >
          {icon}
        </span>
        <span className="truncate text-[10px] text-base-content/60 uppercase tracking-wide">
          {label}
        </span>
      </span>
      <span className="truncate font-medium text-sm tabular-nums">{value}</span>
    </div>
  );
}

/** The tone of a budget by how much of its limit is spent. */
function budgetTone(percent: number): { badge: string; bar: string } {
  if (percent >= 100) return { badge: "bg-error/15 text-error", bar: "bg-error" };
  if (percent >= 80) return { badge: "bg-warning/15 text-warning", bar: "bg-warning" };
  return { badge: "bg-success/15 text-success", bar: "bg-success" };
}

/** Parses an API date ("2026-12-20" or a full ISO string) at noon, so the day does not shift. */
function parseDate(value: string): Date | null {
  const parsed = new Date(
    /^\d{4}-\d{2}-\d{2}/.test(value) ? `${value.slice(0, 10)}T12:00:00` : value,
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function FinappWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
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
      <StateMessage icon={<CloudOff className="size-5" />}>{t("finapp.noConnection")}</StateMessage>
    );
  }

  if (error && !data) {
    return (
      <StateMessage icon={<CloudOff className="size-5" />}>{t("finapp.unreachable")}</StateMessage>
    );
  }

  const currency = data?.base_currency ?? "USD";
  const money = (value: number | undefined) =>
    new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(value ?? 0));
  const shortDate = (value: string) => {
    const parsed = parseDate(value);
    return parsed ? parsed.toLocaleDateString(locale, { day: "numeric", month: "short" }) : value;
  };

  // ── The small form that adds a transaction ─────────────────────────────────────────────────
  if (mode === "add") {
    const options = categories.filter((category) => category.type === kind);
    const kindButton = (value: "expense" | "income") =>
      `btn btn-sm border-0 ${kind === value ? (value === "expense" ? "bg-error text-error-content" : "bg-success text-success-content") : "btn-ghost"}`;
    return (
      <form onSubmit={submit} className="flex h-full flex-col gap-2 overflow-auto p-2">
        <BrandHeader title={title || t("finapp.addTitle")} />

        {/* A segmented expense/income switch instead of a select: the two kinds are the whole form. */}
        <fieldset className="grid min-w-0 grid-cols-2 gap-1 rounded-box bg-base-200 p-1">
          <button
            type="button"
            aria-pressed={kind === "expense"}
            className={kindButton("expense")}
            onClick={() => {
              setKind("expense");
              setCategoryId("");
              setSaved(false);
            }}
          >
            <ArrowDownRight className="size-4" />
            {t("finapp.expense")}
          </button>
          <button
            type="button"
            aria-pressed={kind === "income"}
            className={kindButton("income")}
            onClick={() => {
              setKind("income");
              setCategoryId("");
              setSaved(false);
            }}
          >
            <ArrowUpRight className="size-4" />
            {t("finapp.income")}
          </button>
        </fieldset>

        <input
          className="input input-sm w-full text-base font-medium tabular-nums"
          type="number"
          step="0.01"
          min="0"
          placeholder={t("finapp.amount")}
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
            setSaved(false);
          }}
          required
        />
        <select
          className="select select-sm w-full"
          value={accountId}
          onChange={(event) => {
            setAccountId(event.target.value);
            setSaved(false);
          }}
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
          onChange={(event) => {
            setCategoryId(event.target.value);
            setSaved(false);
          }}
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
          onChange={(event) => {
            setNote(event.target.value);
            setSaved(false);
          }}
        />
        <button
          type="submit"
          className={`btn btn-sm w-full ${saved ? "btn-success" : "btn-primary"}`}
          disabled={saving || !amount || !accountId}
        >
          {saved ? <Check className="size-4" /> : <Plus className="size-4" />}
          {saved ? t("finapp.added") : t("finapp.add")}
        </button>
        {error && <p className="rounded-field bg-error/10 px-2 py-1 text-error text-xs">{error}</p>}
      </form>
    );
  }

  // ── The summary ────────────────────────────────────────────────────────────────────────────
  if (!data) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-3">
        <span className="loading loading-spinner loading-md text-primary" aria-hidden />
        <span className="text-base-content/60 text-sm">{t("finapp.loading")}</span>
      </div>
    );
  }

  const monthTotal = Math.abs(data.month.income) + Math.abs(data.month.expense);
  const incomeShare = monthTotal > 0 ? (Math.abs(data.month.income) / monthTotal) * 100 : 0;
  const topCategoryAmount = Math.max(
    0,
    ...data.top_categories.map((category) => Math.abs(category.amount)),
  );
  const nextDebt = data.debts.next?.[0];

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-auto p-2">
      <BrandHeader title={title || t("widgetType.finapp")} />

      {chosen.has("balance") && (
        <div className="rounded-box border border-primary/10 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent px-3 py-2.5">
          <span className="flex items-center gap-1.5 font-medium text-[10px] text-base-content/60 uppercase tracking-wide">
            <Wallet className="size-3.5" />
            {t("finapp.balance")}
          </span>
          <span className="mt-1 block truncate font-semibold text-3xl tabular-nums leading-none">
            {money(data.total_balance)}
          </span>
          {data.accounts.length > 0 && (
            <span className="mt-1 block truncate text-base-content/50 text-xs">
              {t("finapp.accountsCount", { count: data.accounts.length })}
            </span>
          )}
        </div>
      )}

      {chosen.has("month") && (
        <div className="flex flex-col gap-1.5">
          <SectionHeader icon={<CalendarDays className="size-3.5" />}>
            {t("finapp.month")}
          </SectionHeader>
          <div className="grid grid-cols-2 gap-2">
            <MoneyCard
              label={t("finapp.income")}
              value={money(data.month.income)}
              icon={<ArrowUpRight className="size-3.5" />}
              tileClass="bg-success/15 text-success"
            />
            <MoneyCard
              label={t("finapp.expense")}
              value={money(data.month.expense)}
              icon={<ArrowDownRight className="size-3.5" />}
              tileClass="bg-error/10 text-error"
            />
          </div>
          <div className="flex h-1.5 overflow-hidden rounded-full bg-base-200" aria-hidden="true">
            <span className="h-full bg-success" style={{ width: `${incomeShare}%` }} />
            <span className="h-full bg-error" style={{ width: `${100 - incomeShare}%` }} />
          </div>
          <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
            <span className="truncate text-base-content/60">{t("finapp.net")}</span>
            <span
              className={`shrink-0 font-medium tabular-nums ${
                data.month.net > 0
                  ? "text-success"
                  : data.month.net < 0
                    ? "text-error"
                    : "text-base-content/60"
              }`}
            >
              {money(data.month.net)}
            </span>
          </div>
        </div>
      )}

      {chosen.has("categories") && data.top_categories.length > 0 && (
        <div className="flex flex-col gap-1">
          <SectionHeader icon={<Tag className="size-3.5" />}>
            {t("finapp.categories")}
          </SectionHeader>
          <ul className="flex flex-col">
            {data.top_categories.slice(0, 5).map((category) => (
              <li
                key={category.id}
                className="flex flex-col gap-1 rounded-field px-1.5 py-1 hover:bg-base-200/60"
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`inline-block size-2.5 shrink-0 rounded-full ${category.color ? "" : "bg-base-content/30"}`}
                    style={category.color ? { backgroundColor: category.color } : undefined}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{category.name}</span>
                  <span className="shrink-0 font-medium text-sm tabular-nums">
                    {money(category.amount)}
                  </span>
                </span>
                <span className="ml-4.5 h-1 overflow-hidden rounded-full bg-base-200" aria-hidden>
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${topCategoryAmount > 0 ? (Math.abs(category.amount) / topCategoryAmount) * 100 : 0}%`,
                      backgroundColor: category.color ?? "var(--color-primary)",
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {chosen.has("budgets") && data.budgets.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <SectionHeader icon={<PiggyBank className="size-3.5" />}>
            {t("finapp.budgets")}
          </SectionHeader>
          <ul className="flex flex-col gap-1.5">
            {data.budgets.slice(0, 4).map((budget) => {
              const tone = budgetTone(budget.percent);
              const remaining = budget.limit - budget.spent;
              return (
                <li
                  key={budget.id}
                  className="rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5"
                >
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {budget.name ?? t("finapp.budget")}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 font-medium text-[10px] tabular-nums ${tone.badge}`}
                    >
                      {Math.round(budget.percent)}%
                    </span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
                    <span className="text-base-content/70">
                      {money(budget.spent)} / {money(budget.limit)}
                    </span>
                    {remaining >= 0 ? (
                      <span className="text-base-content/45">
                        {t("finapp.remaining", { value: money(remaining) })}
                      </span>
                    ) : (
                      <span className="text-error">
                        {t("finapp.overBy", { value: money(Math.abs(remaining)) })}
                      </span>
                    )}
                  </span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-base-300">
                    <span
                      className={`block h-full rounded-full ${budget.color ? "" : tone.bar}`}
                      style={{
                        width: `${Math.min(100, Math.max(0, budget.percent))}%`,
                        ...(budget.color ? { backgroundColor: budget.color } : {}),
                      }}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {chosen.has("debts") && (
        <div className="flex flex-col gap-1.5">
          <SectionHeader icon={<Scale className="size-3.5" />}>{t("finapp.debts")}</SectionHeader>
          <div className="grid grid-cols-2 gap-2">
            <MoneyCard
              label={t("finapp.owed")}
              value={money(data.debts.owed)}
              icon={<ArrowDownRight className="size-3.5" />}
              tileClass="bg-error/10 text-error"
            />
            <MoneyCard
              label={t("finapp.lent")}
              value={money(data.debts.lent)}
              icon={<ArrowUpRight className="size-3.5" />}
              tileClass="bg-success/15 text-success"
            />
          </div>
          {nextDebt && (
            <div className="flex items-center gap-2 rounded-field bg-base-200/60 px-2 py-1 text-xs">
              <CalendarClock className="size-3.5 shrink-0 text-base-content/45" />
              <span className="min-w-0 flex-1 truncate">{nextDebt.name}</span>
              <span className="shrink-0 text-base-content/55">{shortDate(nextDebt.date)}</span>
              <span className="shrink-0 font-medium tabular-nums">{money(nextDebt.amount)}</span>
            </div>
          )}
        </div>
      )}

      {chosen.has("upcoming") && data.upcoming.length > 0 && (
        <div className="flex flex-col gap-1">
          <SectionHeader icon={<CalendarClock className="size-3.5" />}>
            {t("finapp.upcoming")}
          </SectionHeader>
          <ul className="flex flex-col">
            {data.upcoming.slice(0, 5).map((item) => {
              const parsed = parseDate(item.date);
              return (
                <li
                  key={item.id}
                  className="flex items-center gap-2 rounded-field px-1.5 py-1 hover:bg-base-200/60"
                >
                  <span className="flex w-9 shrink-0 flex-col items-center justify-center rounded-field bg-base-200 py-0.5">
                    <span className="font-semibold text-sm leading-none tabular-nums">
                      {parsed
                        ? parsed.toLocaleDateString(locale, { day: "numeric" })
                        : item.date.slice(8, 10)}
                    </span>
                    <span className="text-[10px] text-base-content/50 uppercase">
                      {parsed
                        ? parsed.toLocaleDateString(locale, { month: "short" })
                        : item.date.slice(5, 7)}
                    </span>
                  </span>
                  <Tooltip
                    label={
                      parsed
                        ? parsed.toLocaleDateString(locale, {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })
                        : item.date
                    }
                    className="min-w-0 flex-1"
                  >
                    <span className="block truncate text-sm">{item.name}</span>
                  </Tooltip>
                  <span className="shrink-0 font-medium text-sm tabular-nums">
                    {money(item.amount)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
