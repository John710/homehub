"use client";

/**
 * HomeHub — the shared pieces of the finapp widgets.
 *
 * The data hook, the through-proxy call and the visual blocks (balance, month, categories,
 * budgets, debts, upcoming payments) plus the add-a-transaction form live here, so each
 * standalone finapp widget draws its block the same way. Every call goes through /api/proxy
 * with the connection, so the finapp API token stays on the server.
 */

import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CalendarDays,
  Check,
  FileText,
  PiggyBank,
  Plus,
  RefreshCw,
  Scale,
  Tag,
  Wallet,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";
import { Tooltip } from "@/components/tooltip";
import { matchServiceIcon } from "@/lib/service-icons";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

export interface FinappSummary {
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

/** Formats an amount in the summary's base currency, in the panel's locale. */
export type MoneyFormat = (value: number | undefined) => string;

export function makeMoney(locale: string, currency: string): MoneyFormat {
  return (value: number | undefined) =>
    new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(value ?? 0));
}

/** A call to finapp through the connection's proxy. */
export async function throughProxy<T>(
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

/** The finapp summary for a connection, refreshed every five minutes. */
export function useFinappSummary(connectionId: string) {
  const [data, setData] = useState<FinappSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return { data, error, load };
}

/** The widget header, as in the familee widget: the mark and the caption in small uppercase. */
export function BrandHeader({
  title,
  onRefresh,
}: {
  title: string;
  onRefresh?: () => Promise<void> | void;
}) {
  const t = useTranslations();
  const icon = matchServiceIcon("finapp");
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    if (!onRefresh || busy) return;
    setBusy(true);
    try {
      await onRefresh();
    } catch {
      // The widget's own error state says what failed; a refresh press stays quiet.
    } finally {
      setBusy(false);
    }
  };
  return (
    <p className="group/caption flex items-center gap-1.5 px-1 font-medium text-base-content/60 text-xs uppercase tracking-wide">
      {icon ? (
        // biome-ignore lint/performance/noImgElement: our own route serves the icon
        <img src={icon} alt="" className="size-4 shrink-0" />
      ) : (
        <Wallet className="size-4 shrink-0" />
      )}
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {onRefresh && (
        <Tooltip label={t("common.refresh")} className="shrink-0">
          <button
            type="button"
            aria-label={t("common.refresh")}
            className="widget-no-drag pointer-events-none flex size-5 items-center justify-center rounded-full opacity-0 transition-opacity group-hover/caption:pointer-events-auto group-hover/caption:opacity-100 hover:bg-base-200 focus-visible:pointer-events-auto focus-visible:opacity-100"
            onClick={() => void refresh()}
          >
            <RefreshCw className={`size-3.5 ${busy ? "animate-spin" : ""}`} />
          </button>
        </Tooltip>
      )}
    </p>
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
export function StateMessage({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-base-200 text-base-content/45">
        {icon}
      </span>
      <span className="text-base-content/60 text-sm">{children}</span>
    </div>
  );
}

/** The loading state: skeleton blocks where the numbers will land. */
export function LoadingState() {
  return <WidgetSkeleton rows={4} />;
}

/** What a standalone block widget shows when its list is empty. */
function EmptyNote() {
  const t = useTranslations();
  return (
    <p className="px-1 py-4 text-center text-base-content/50 text-sm">{t("finapp.emptyBlock")}</p>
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

// ── The blocks ─────────────────────────────────────────────────────────────────────────────────

/** The balance hero card: the total, and how many accounts it sums up. */
export function BalanceBlock({
  data,
  money,
  showLabel = true,
}: {
  data: FinappSummary;
  money: MoneyFormat;
  showLabel?: boolean;
}) {
  const t = useTranslations();
  return (
    <div className="rounded-box border border-primary/10 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent px-3 py-2.5">
      {showLabel && (
        <span className="flex items-center gap-1.5 font-medium text-[10px] text-base-content/60 uppercase tracking-wide">
          <Wallet className="size-3.5" />
          {t("finapp.balance")}
        </span>
      )}
      <span
        className={`block truncate font-semibold text-3xl tabular-nums leading-none ${showLabel ? "mt-1" : ""}`}
      >
        {money(data.total_balance)}
      </span>
      {data.accounts.length > 0 && (
        <span className="mt-1 block truncate text-base-content/50 text-xs">
          {t("finapp.accountsCount", { count: data.accounts.length })}
        </span>
      )}
    </div>
  );
}

/** The accounts, each with its own balance in its own currency. */
export function AccountsBlock({
  data,
  heading = true,
}: {
  data: FinappSummary;
  heading?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  if (data.accounts.length === 0) return heading ? null : <EmptyNote />;
  return (
    <div className="flex flex-col gap-1">
      {heading && (
        <SectionHeader icon={<Wallet className="size-3.5" />}>{t("finapp.accounts")}</SectionHeader>
      )}
      <ul className="flex flex-col">
        {data.accounts.map((account) => (
          <li
            key={account.id}
            className="flex items-center gap-2 rounded-field px-1.5 py-1 hover:bg-base-200/60"
          >
            <span className="min-w-0 flex-1 truncate text-sm">{account.name}</span>
            <span className="shrink-0 rounded-full bg-base-200 px-1.5 py-0.5 font-medium text-[10px] text-base-content/60 uppercase">
              {account.currency}
            </span>
            <span className="shrink-0 font-medium text-sm tabular-nums">
              {makeMoney(locale, account.currency)(account.balance)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The month: income and expense cards, their proportion bar and the net. */
export function MonthBlock({
  data,
  money,
  heading = true,
}: {
  data: FinappSummary;
  money: MoneyFormat;
  heading?: boolean;
}) {
  const t = useTranslations();
  const monthTotal = Math.abs(data.month.income) + Math.abs(data.month.expense);
  const incomeShare = monthTotal > 0 ? (Math.abs(data.month.income) / monthTotal) * 100 : 0;
  return (
    <div className="flex flex-col gap-1.5">
      {heading && (
        <SectionHeader icon={<CalendarDays className="size-3.5" />}>
          {t("finapp.month")}
        </SectionHeader>
      )}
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
  );
}

/** The top expense categories, each with a bar for its share of the largest one. */
export function CategoriesBlock({
  data,
  money,
  heading = true,
}: {
  data: FinappSummary;
  money: MoneyFormat;
  heading?: boolean;
}) {
  const t = useTranslations();
  if (data.top_categories.length === 0) return heading ? null : <EmptyNote />;
  const topAmount = Math.max(
    0,
    ...data.top_categories.map((category) => Math.abs(category.amount)),
  );
  return (
    <div className="flex flex-col gap-1">
      {heading && (
        <SectionHeader icon={<Tag className="size-3.5" />}>{t("finapp.categories")}</SectionHeader>
      )}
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
                  width: `${topAmount > 0 ? (Math.abs(category.amount) / topAmount) * 100 : 0}%`,
                  backgroundColor: category.color ?? "var(--color-primary)",
                }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The budgets: spent of the limit, a percent badge and what is left (or over). */
export function BudgetsBlock({
  data,
  money,
  heading = true,
}: {
  data: FinappSummary;
  money: MoneyFormat;
  heading?: boolean;
}) {
  const t = useTranslations();
  if (data.budgets.length === 0) return heading ? null : <EmptyNote />;
  return (
    <div className="flex flex-col gap-1.5">
      {heading && (
        <SectionHeader icon={<PiggyBank className="size-3.5" />}>
          {t("finapp.budgets")}
        </SectionHeader>
      )}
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
  );
}

/** The debts: owed and lent as two cards, plus the nearest due debt when there is one. */
export function DebtsBlock({
  data,
  money,
  heading = true,
}: {
  data: FinappSummary;
  money: MoneyFormat;
  heading?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const nextDebt = data.debts.next?.[0];
  const shortDate = (value: string) => {
    const parsed = parseDate(value);
    return parsed ? parsed.toLocaleDateString(locale, { day: "numeric", month: "short" }) : value;
  };
  return (
    <div className="flex flex-col gap-1.5">
      {heading && (
        <SectionHeader icon={<Scale className="size-3.5" />}>{t("finapp.debts")}</SectionHeader>
      )}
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
  );
}

/** The upcoming payments, each with a calendar tile for its day. */
export function UpcomingBlock({
  data,
  money,
  heading = true,
}: {
  data: FinappSummary;
  money: MoneyFormat;
  heading?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  if (data.upcoming.length === 0) return heading ? null : <EmptyNote />;
  return (
    <div className="flex flex-col gap-1">
      {heading && (
        <SectionHeader icon={<CalendarClock className="size-3.5" />}>
          {t("finapp.upcoming")}
        </SectionHeader>
      )}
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
  );
}

// ── The add-a-transaction form ─────────────────────────────────────────────────────────────────

/** One labeled field with a leading icon: the caption the settings forms use, at widget size. */
function FormField({
  label,
  icon,
  children,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  // The control sits inside the icon wrapper, so the label points at it by id instead.
  const id = useId();
  const control = isValidElement<{ id?: string }>(children)
    ? cloneElement(children as ReactElement<{ id?: string }>, { id })
    : children;
  return (
    <label htmlFor={id} className="flex flex-col gap-1">
      <span className="px-0.5 font-medium text-[10px] text-base-content/55 uppercase tracking-wide">
        {label}
      </span>
      <span className="relative block">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base-content/40">
          {icon}
        </span>
        {control}
      </span>
    </label>
  );
}

// Compact (sm) fields: the whole form has to fit a standard 3x2 widget without scrolling.
const fieldClass = "input input-sm w-full bg-base-200/60 pl-9";
const selectFieldClass = "select select-sm w-full bg-base-200/60 pl-9";

/**
 * The form that creates a transaction: a segmented expense/income switch over labeled fields
 * (amount, account, category, note). `onSaved` re-reads the summary so the account balances
 * in the select stay fresh.
 */
export function FinappAddForm({
  connectionId,
  title,
  showTitle = true,
  data,
  money,
  onSaved,
  onRefresh,
}: {
  connectionId: string;
  title: string;
  /** The caption above the form: hidden when the owner turned it off. */
  showTitle?: boolean;
  data: FinappSummary | null;
  money: MoneyFormat;
  onSaved: () => Promise<void> | void;
  /** Re-reads the summary (the caption's refresh button); the account balances follow. */
  onRefresh?: () => Promise<void> | void;
}) {
  const t = useTranslations();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // The form needs the category list, which the summary does not carry.
  useEffect(() => {
    if (!connectionId) return;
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
  }, [connectionId]);

  const options = useMemo(
    () => categories.filter((category) => category.type === kind),
    [categories, kind],
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    setFormError(null);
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
      await onSaved();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const kindButton = (value: "expense" | "income") =>
    `btn btn-sm border-0 ${kind === value ? (value === "expense" ? "bg-error text-error-content" : "bg-success text-success-content") : "btn-ghost"}`;

  return (
    <form onSubmit={submit} className="flex h-full flex-col gap-2 overflow-auto p-2">
      {showTitle && <BrandHeader title={title || t("finapp.addTitle")} onRefresh={onRefresh} />}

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

      <FormField label={t("finapp.amount")} icon={<Banknote className="size-4" />}>
        <input
          className={`${fieldClass} font-semibold text-base tabular-nums`}
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          placeholder="0.00"
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
            setSaved(false);
          }}
          required
        />
      </FormField>

      <FormField label={t("finapp.account")} icon={<Wallet className="size-4" />}>
        <select
          className={selectFieldClass}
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
      </FormField>

      <FormField label={t("finapp.category")} icon={<Tag className="size-4" />}>
        <select
          className={selectFieldClass}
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
      </FormField>

      <FormField label={t("finapp.note")} icon={<FileText className="size-4" />}>
        <input
          className={fieldClass}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            setSaved(false);
          }}
        />
      </FormField>

      <button
        type="submit"
        className={`btn btn-sm w-full ${saved ? "btn-success" : "btn-primary"}`}
        disabled={saving || !amount || !accountId}
      >
        {saved ? <Check className="size-4" /> : <Plus className="size-4" />}
        {saved ? t("finapp.added") : t("finapp.add")}
      </button>
      {formError && (
        <p className="rounded-field bg-error/10 px-2 py-1 text-error text-xs">{formError}</p>
      )}
    </form>
  );
}
