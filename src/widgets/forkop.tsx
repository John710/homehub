"use client";

/**
 * HomeHub — the "Forkop" widget: the router's sing-box selector (StressKVN-out by default).
 *
 * Shows the current connection type and its measured delay, and lets the owner force a
 * different protocol from the group's options. Reading and switching go through our own
 * /api/forkop route (sing-box's Clash API on the router); the widget polls every 30 s.
 */

import { Shuffle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface ForkopOption {
  name: string;
  type: string;
  delay: number | null;
  current: boolean;
}

interface ForkopState {
  group: string;
  current: string;
  currentDelay: number | null;
  options: ForkopOption[];
}

const POLL_MS = 30_000;
const DEFAULT_PORT = 9090;
const DEFAULT_GROUP = "StressKVN-out";

type Translator = (key: string, values?: Record<string, string | number>) => string;

function delayClass(delay: number | null): string {
  if (delay === null) return "text-base-content/40";
  if (delay <= 200) return "text-success";
  if (delay <= 450) return "text-warning";
  return "text-error";
}

export function ForkopWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const confirm = useConfirm();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const clashPort =
    typeof config.clashPort === "number" && config.clashPort > 0 ? config.clashPort : DEFAULT_PORT;
  const group =
    typeof config.group === "string" && config.group.trim() ? config.group.trim() : DEFAULT_GROUP;
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.forkop");
  const showTitle = config.showTitle !== false;

  const [state, setState] = useState<ForkopState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);

  const labelOf = useCallback(
    (name: string, translate: Translator) =>
      /urltest/i.test(name) ? translate("forkop.fastest") : name,
    [],
  );

  const load = useCallback(async () => {
    if (!connectionId) return;
    try {
      const res = await fetch(
        `/api/forkop?connectionId=${encodeURIComponent(connectionId)}&port=${clashPort}&group=${encodeURIComponent(group)}`,
      );
      const data = (await res.json()) as ForkopState & { message?: string };
      if (!res.ok) throw new Error(data.message ?? "error");
      setState(data);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [connectionId, clashPort, group]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  async function switchTo(option: ForkopOption) {
    if (option.current || switching) return;
    const ok = await confirm({
      title: t("forkop.switchTitle"),
      description: t("forkop.switchConfirm", { name: labelOf(option.name, t) }),
      confirmLabel: t("forkop.switchConfirmLabel"),
    });
    if (!ok) return;
    setSwitching(option.name);
    setError(null);
    try {
      const res = await fetch("/api/forkop", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          connectionId,
          port: clashPort,
          group,
          name: option.name,
        }),
      });
      if (!res.ok) throw new Error("switch failed");
      await load();
    } catch {
      setError(t("forkop.switchFailed"));
    } finally {
      setSwitching(null);
    }
  }

  const caption = (
    <WidgetCaption
      icon={<Shuffle className="size-4" />}
      title={title}
      showTitle={showTitle}
      onRefresh={load}
    />
  );

  if (!connectionId) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("forkop.noConnection")}
        </p>
      </div>
    );
  }
  if (error && state === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {error}
        </p>
      </div>
    );
  }
  if (state === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <WidgetSkeleton rows={4} />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {caption}
      <p className="flex items-center gap-2 px-1 text-xs">
        <span className="text-base-content/60">{t("forkop.current")}:</span>
        <span className="min-w-0 flex-1 truncate font-medium text-sm text-base-content">
          {labelOf(state.current, t)}
        </span>
        {state.currentDelay !== null && (
          <span className={`shrink-0 tabular-nums ${delayClass(state.currentDelay)}`}>
            {t("forkop.delayMs", { ms: state.currentDelay })}
          </span>
        )}
      </p>
      {error && <p className="px-1 text-error text-xs">{error}</p>}
      {state.options.length === 0 ? (
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("forkop.empty")}
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
          {state.options.map((option) => (
            <li key={option.name}>
              <button
                type="button"
                className={`widget-no-drag flex w-full items-center gap-2 rounded-field px-1 py-1 text-left transition-colors hover:bg-base-200/70 ${
                  option.current ? "bg-base-200/70" : ""
                } ${switching === option.name ? "opacity-60" : ""}`}
                disabled={Boolean(switching) || option.current}
                onClick={() => void switchTo(option)}
              >
                <span
                  className={`size-2 shrink-0 rounded-full ${option.current ? "bg-success" : "bg-base-content/25"}`}
                  aria-hidden
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{labelOf(option.name, t)}</span>
                  {option.type && (
                    <span className="truncate text-[10px] text-base-content/45">{option.type}</span>
                  )}
                </span>
                <span className={`shrink-0 text-xs tabular-nums ${delayClass(option.delay)}`}>
                  {option.delay !== null ? t("forkop.delayMs", { ms: option.delay }) : "—"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
