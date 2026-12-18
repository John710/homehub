/** Domain notification watchers; persistent state and transitions retain their existing contract. */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { connectionJson } from "@/lib/connection-http";
import { type NewNotification, notifyUser } from "@/lib/notify";
import { budgetLevel, daysUntil, latchStep } from "@/lib/notify-rules";
import { getNotifyState, setNotifyState } from "@/lib/notify-state";

type ConnectionRow = typeof integrationConnection.$inferSelect;
const ALL_CHANNELS: NewNotification["channels"] = ["bell", "push", "shoutrrr"];
const FINAPP_POLL_MS = 15 * 60_000;
const FAMILEE_POLL_MS = 6 * 60 * 60_000;
export function createIntegrationWatchers({ due, hostLabel, widgetHref, guard }: {
  due: (key: string, intervalMs: number) => Promise<boolean>;
  guard: (operation: () => Promise<void>) => Promise<void>;
  hostLabel: (connection: ConnectionRow) => string;
  widgetHref: (userId: string, types: string[], match?: (config: Record<string, unknown>) => boolean) => Promise<string | null>;
}) {
  /** Formats a money amount the way the finapp widgets do, for notification params. */
  function formatMoney(value: number, currency: string): string {
    try {
      return new Intl.NumberFormat("ru-RU", { style: "currency", currency }).format(value);
    } catch {
      return `${value} ${currency}`;
    }
  }

  // ── FinApp finances ───────────────────────────────────────────────────────────────────────────

  interface FinappWatchSummary {
    base_currency?: string;
    accounts?: Array<{ id: number; name: string; currency: string; balance: number }>;
    budgets?: Array<{
      id: number;
      name: string | null;
      limit: number;
      spent: number;
      percent: number;
    }>;
    debts?: {
      next?: Array<{ id: number; name: string; type: string; date: string; amount: number }>;
    };
  }

  async function watchFinappConnection(conn: ConnectionRow): Promise<void> {
    const summary = await connectionJson<FinappWatchSummary>(
      conn,
      "/api/v1/integrations/summary",
      "GET",
      1024 * 1024,
    );
    if (!summary || typeof summary !== "object") return;
    const href = await widgetHref(conn.userId, ["finapp-budgets", "finapp-balance", "finapp-debts"]);

    for (const budget of summary.budgets ?? []) {
      const level = budgetLevel(budget.percent);
      const name = budget.name ?? `#${budget.id}`;
      const params = { name, percent: Math.round(budget.percent) };
      const warnKey = `finapp-budget-warn:${conn.id}:${budget.id}`;
      const overKey = `finapp-budget-over:${conn.id}:${budget.id}`;
      const warnPrev = await getNotifyState<{ alerted?: boolean }>(warnKey);
      const warnStep = latchStep(warnPrev?.alerted ?? false, level !== "ok");
      if (warnStep.fire && level === "warn") {
        await notifyUser(conn.userId, {
          type: "finapp_budget_warn",
          titleKey: "notifications.items.finappBudgetWarn",
          bodyKey: "notifications.items.finappBudgetWarnBody",
          params,
          href: href ?? undefined,
          dedupeKey: warnKey,
          channels: ALL_CHANNELS,
        });
      }
      if (warnPrev?.alerted !== warnStep.alerted)
        await setNotifyState(warnKey, { alerted: warnStep.alerted });

      const overPrev = await getNotifyState<{ alerted?: boolean }>(overKey);
      const overStep = latchStep(overPrev?.alerted ?? false, level === "over");
      if (overStep.fire) {
        await notifyUser(conn.userId, {
          type: "finapp_budget_over",
          titleKey: "notifications.items.finappBudgetOver",
          bodyKey: "notifications.items.finappBudgetOverBody",
          params,
          href: href ?? undefined,
          dedupeKey: overKey,
          channels: ALL_CHANNELS,
        });
      }
      if (overPrev?.alerted !== overStep.alerted)
        await setNotifyState(overKey, { alerted: overStep.alerted });
    }

    for (const account of summary.accounts ?? []) {
      const key = `finapp-neg:${conn.id}:${account.id}`;
      const prev = await getNotifyState<{ alerted?: boolean }>(key);
      const step = latchStep(prev?.alerted ?? false, account.balance < 0);
      if (step.fire) {
        await notifyUser(conn.userId, {
          type: "finapp_negative",
          titleKey: "notifications.items.finappNegative",
          bodyKey: "notifications.items.finappNegativeBody",
          params: {
            account: account.name,
            balance: formatMoney(account.balance, account.currency),
          },
          href: href ?? undefined,
          dedupeKey: key,
          channels: ALL_CHANNELS,
        });
      }
      if (prev?.alerted !== step.alerted) await setNotifyState(key, { alerted: step.alerted });
    }

    const nextDebt = summary.debts?.next?.[0];
    if (nextDebt) {
      const days = daysUntil(nextDebt.date);
      if (days === 0 || days === 1) {
        const key = `finapp-debt:${conn.id}:${nextDebt.id}:${nextDebt.date}`;
        const prev = await getNotifyState<{ alerted?: boolean }>(key);
        const step = latchStep(prev?.alerted ?? false, true);
        if (step.fire) {
          const variant = days === 0 ? "Today" : "Tomorrow";
          await notifyUser(conn.userId, {
            type: "finapp_debt_due",
            titleKey: `notifications.items.finappDebt${variant}`,
            bodyKey: `notifications.items.finappDebt${variant}Body`,
            params: {
              name: nextDebt.name,
              amount: formatMoney(nextDebt.amount, summary.base_currency ?? ""),
              date: nextDebt.date,
            },
            href: href ?? undefined,
            dedupeKey: key,
            channels: ALL_CHANNELS,
          });
        }
        if (prev?.alerted !== step.alerted) await setNotifyState(key, { alerted: step.alerted });
      }
    }
  }

  async function watchFinapp(): Promise<void> {
    const connections = await db
      .select()
      .from(integrationConnection)
      .where(eq(integrationConnection.providerId, "finapp"));
    for (const conn of connections) {
      if (!(await due(`finapp-poll:${conn.id}`, FINAPP_POLL_MS))) continue;
      await guard(() => watchFinappConnection(conn));
    }
  }

  // ── Familee birthdays ─────────────────────────────────────────────────────────────────────────

  async function watchFamilee(): Promise<void> {
    const connections = await db
      .select()
      .from(integrationConnection)
      .where(eq(integrationConnection.providerId, "familee"));
    for (const conn of connections) {
      if (!(await due(`familee-poll:${conn.id}`, FAMILEE_POLL_MS))) continue;
      await guard(async () => {
        const answer = await connectionJson<{
          items?: Array<{ id: string; name: string; date: string; inDays: number; turns: number }>;
        }>(conn, "/api/integrations/birthdays?days=2", "GET", 256 * 1024);
        const href = await widgetHref(conn.userId, ["familee"]);
        for (const item of answer?.items ?? []) {
          if (item.inDays > 1) continue;
          const variant = item.inDays <= 0 ? "Today" : "Tomorrow";
          const key = `familee-bday:${conn.id}:${item.id}:${item.date}:${variant}`;
          const prev = await getNotifyState<{ alerted?: boolean }>(key);
          const step = latchStep(prev?.alerted ?? false, true);
          if (step.fire) {
            await notifyUser(conn.userId, {
              type: "familee_birthday",
              titleKey: `notifications.items.famileeBirthday${variant}`,
              bodyKey: `notifications.items.famileeBirthday${variant}Body`,
              params: { name: item.name, turns: item.turns },
              href: href ?? undefined,
              dedupeKey: key,
              channels: ALL_CHANNELS,
            });
          }
          if (prev?.alerted !== step.alerted) await setNotifyState(key, { alerted: step.alerted });
        }
      });
    }
  }

  return { watchFinapp, watchFamilee };
}
