"use client";

/**
 * HomeHub — the standalone finapp widgets, one per block of the summary plus the
 * add-a-transaction form, so the owner adds exactly the piece of finapp a page needs.
 *
 * Each one is its own widget type with the same settings (the connection and an optional
 * caption) and draws its block from finapp-shared.tsx, fed by the finapp summary.
 */

import { CloudOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { FinappMetric } from "@/lib/widgets";
import {
  AccountsBlock,
  BalanceBlock,
  BrandHeader,
  BudgetsBlock,
  CategoriesBlock,
  DebtsBlock,
  FinappAddForm,
  LoadingState,
  MonthBlock,
  makeMoney,
  StateMessage,
  UpcomingBlock,
  useFinappSummary,
} from "@/widgets/finapp-shared";

/** One block on its own: the branded header over the block, without the block's own caption. */
function FinappBlockWidget({
  config,
  metric,
}: {
  config: Record<string, unknown>;
  metric: FinappMetric;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const { data, error, load } = useFinappSummary(connectionId);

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

  if (!data) return <LoadingState />;

  const money = makeMoney(locale, data.base_currency);

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-auto p-2">
      {showTitle && <BrandHeader title={title || t(`finapp.${metric}`)} onRefresh={load} />}
      {error && (
        <p role="status" className="text-warning text-xs">
          {t("common.staleData")}
        </p>
      )}
      {metric === "balance" && <BalanceBlock data={data} money={money} showLabel={false} />}
      {metric === "accounts" && <AccountsBlock data={data} heading={false} />}
      {metric === "month" && <MonthBlock data={data} money={money} heading={false} />}
      {metric === "categories" && <CategoriesBlock data={data} money={money} heading={false} />}
      {metric === "budgets" && <BudgetsBlock data={data} money={money} heading={false} />}
      {metric === "debts" && <DebtsBlock data={data} money={money} heading={false} />}
      {metric === "upcoming" && <UpcomingBlock data={data} money={money} heading={false} />}
    </div>
  );
}

/** The balance on its own: the hero card, nothing else. */
export function FinappBalanceWidget({ config }: { config: Record<string, unknown> }) {
  return <FinappBlockWidget config={config} metric="balance" />;
}

/** The accounts on their own: every account with its balance. */
export function FinappAccountsWidget({ config }: { config: Record<string, unknown> }) {
  return <FinappBlockWidget config={config} metric="accounts" />;
}

/** The month on its own: income, expense and the net. */
export function FinappMonthWidget({ config }: { config: Record<string, unknown> }) {
  return <FinappBlockWidget config={config} metric="month" />;
}

/** The top categories on their own. */
export function FinappCategoriesWidget({ config }: { config: Record<string, unknown> }) {
  return <FinappBlockWidget config={config} metric="categories" />;
}

/** The budgets on their own. */
export function FinappBudgetsWidget({ config }: { config: Record<string, unknown> }) {
  return <FinappBlockWidget config={config} metric="budgets" />;
}

/** The debts on their own. */
export function FinappDebtsWidget({ config }: { config: Record<string, unknown> }) {
  return <FinappBlockWidget config={config} metric="debts" />;
}

/** The upcoming payments on their own. */
export function FinappUpcomingWidget({ config }: { config: Record<string, unknown> }) {
  return <FinappBlockWidget config={config} metric="upcoming" />;
}

/** The add-a-transaction form on its own. */
export function FinappAddWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const { data, error, load } = useFinappSummary(connectionId);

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

  const money = makeMoney(locale, data?.base_currency ?? "USD");
  return (
    <FinappAddForm
      connectionId={connectionId}
      title={title}
      showTitle={showTitle}
      data={data}
      money={money}
      onSaved={load}
      onRefresh={load}
    />
  );
}
