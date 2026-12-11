"use client";

/**
 * HomeHub — the "finapp" widget (the combined one).
 *
 * Two modes: the summary (the blocks the owner chose — balance, the month, the top categories, the
 * budgets, the debts, the upcoming payments) and a small form that adds a transaction. The blocks
 * and the form are shared with the standalone finapp widgets (see finapp-shared.tsx and
 * finapp-widgets.tsx); this combined widget stays for the pages already built with it. Everything
 * goes through /api/proxy with the connection, so the finapp API token stays on the server.
 */

import { CloudOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import { FINAPP_METRICS, type FinappMetric } from "@/lib/widgets";
import {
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

export function FinappWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const mode = config.mode === "add" ? "add" : "summary";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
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

  if (mode === "add") {
    return (
      <FinappAddForm
        connectionId={connectionId}
        title={title}
        showTitle={showTitle}
        data={data}
        money={money}
        onSaved={load}
      />
    );
  }

  if (!data) return <LoadingState />;

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-auto p-2">
      {showTitle && <BrandHeader title={title || t("widgetType.finapp")} />}
      {chosen.has("balance") && <BalanceBlock data={data} money={money} />}
      {chosen.has("month") && <MonthBlock data={data} money={money} />}
      {chosen.has("categories") && <CategoriesBlock data={data} money={money} />}
      {chosen.has("budgets") && <BudgetsBlock data={data} money={money} />}
      {chosen.has("debts") && <DebtsBlock data={data} money={money} />}
      {chosen.has("upcoming") && <UpcomingBlock data={data} money={money} />}
    </div>
  );
}
