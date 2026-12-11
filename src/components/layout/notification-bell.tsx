"use client";

/**
 * HomeHub — the header bell, as in FinApp.
 *
 * The badge counts the unread notifications (checked once a minute); the list opens under the
 * bell, marks an item read when it is opened and offers "read all". A notification that
 * carries a link leads to the screen it is about. Titles are message keys (+ params), so
 * the list speaks the reader's language.
 */

import {
  Activity,
  Archive,
  BatteryLow,
  Bell,
  Cake,
  CircleCheck,
  Container,
  Gauge,
  Globe,
  HardDrive,
  HeartPulse,
  Home,
  KeyRound,
  Package,
  PiggyBank,
  Repeat,
  Router,
  Scale,
  Server,
  ShieldAlert,
  Siren,
  TriangleAlert,
  UserPlus,
  Wallet,
  Wifi,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { useRouter } from "@/i18n/navigation";
import { useDismissable } from "@/lib/use-dismissable";

interface NotificationItem {
  id: string;
  type: string;
  titleKey: string;
  params: Record<string, string | number>;
  bodyKey: string | null;
  href: string | null;
  readAt: number | null;
  createdAt: number;
}

interface NotificationsAnswer {
  notifications: NotificationItem[];
  unreadCount: number;
}

function TypeIcon({ type }: { type: string }) {
  const className = "size-4 shrink-0";
  switch (type) {
    case "image_update":
      return <Package className={className} />;
    case "container_down":
      return <Container className={className} />;
    case "status_down":
      return <Activity className={className} />;
    case "status_up":
      return <CircleCheck className={className} />;
    case "status_slow":
      return <Gauge className={className} />;
    case "cert_expiring":
      return <TriangleAlert className={className} />;
    case "host_down":
      return <Server className={className} />;
    case "disk_full":
      return <HardDrive className={className} />;
    case "app_update":
      return <Package className={className} />;
    case "ha_unavailable":
      return <Wifi className={className} />;
    case "ha_battery":
      return <BatteryLow className={className} />;
    case "ha_critical":
      return <Siren className={className} />;
    case "ha_presence":
      return <Home className={className} />;
    case "finapp_budget_warn":
    case "finapp_budget_over":
      return <PiggyBank className={className} />;
    case "finapp_negative":
      return <Wallet className={className} />;
    case "finapp_debt_due":
      return <Scale className={className} />;
    case "familee_birthday":
      return <Cake className={className} />;
    case "security_new_login":
      return <ShieldAlert className={className} />;
    case "security_new_user":
      return <UserPlus className={className} />;
    case "security_password":
    case "security_2fa":
      return <KeyRound className={className} />;
    case "proxmox_node":
    case "proxmox_vm":
      return <Server className={className} />;
    case "network_new_device":
    case "openwrt_down":
      return <Router className={className} />;
    case "proxmox_storage":
      return <HardDrive className={className} />;
    case "proxmox_backup":
      return <Archive className={className} />;
    case "proxmox_replication":
      return <Repeat className={className} />;
    case "proxmox_ha":
      return <HeartPulse className={className} />;
    case "xui_down":
      return <Globe className={className} />;
    default:
      return <Bell className={className} />;
  }
}

export function NotificationBell() {
  const t = useTranslations();
  const router = useRouter();
  const menu = useDismissable<HTMLDivElement>();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);

  const loadCount = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?limit=1");
      if (!res.ok) return;
      const data = (await res.json()) as NotificationsAnswer;
      setCount(Number(data.unreadCount ?? 0));
    } catch {
      // The bell stays quiet when the API cannot be reached.
    }
  }, []);

  useEffect(() => {
    void loadCount();
    const timer = window.setInterval(() => void loadCount(), 60_000);
    return () => window.clearInterval(timer);
  }, [loadCount]);

  useEffect(() => {
    if (!menu.open) return;
    void (async () => {
      try {
        const res = await fetch("/api/notifications?limit=20");
        const data = res.ok
          ? ((await res.json()) as NotificationsAnswer)
          : { notifications: [], unreadCount: 0 };
        setItems(Array.isArray(data.notifications) ? data.notifications : []);
        setCount(Number(data.unreadCount ?? 0));
      } catch {
        setItems([]);
      }
    })();
  }, [menu.open]);

  async function open(item: NotificationItem) {
    if (!item.readAt) {
      try {
        await fetch("/api/notifications", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: item.id }),
        });
        setItems((prev) =>
          prev.map((one) => (one.id === item.id ? { ...one, readAt: Date.now() } : one)),
        );
        setCount((value) => Math.max(0, value - 1));
      } catch {
        // The next poll shows the truth.
      }
    }
    if (item.href) {
      menu.close();
      router.push(item.href);
    }
  }

  async function readAll() {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      setItems((prev) => prev.map((one) => ({ ...one, readAt: one.readAt ?? Date.now() })));
      setCount(0);
    } catch {
      // Nothing to do; the next poll will retry the count.
    }
  }

  return (
    <div ref={menu.ref} className="relative">
      <Tooltip label={t("notifications.title")}>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-square relative"
          aria-label={t("notifications.title")}
          aria-expanded={menu.open}
          onClick={menu.toggle}
        >
          <Bell className="size-4" />
          {count > 0 && (
            <span className="absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full bg-error text-[10px] text-error-content">
              {count > 9 ? "9+" : count}
            </span>
          )}
        </button>
      </Tooltip>

      {menu.open && (
        <div className="absolute right-0 z-30 mt-2 flex w-80 flex-col rounded-box border border-base-300 bg-base-100 p-1.5 shadow-lg">
          <div className="flex items-center justify-between gap-2 border-base-300 border-b px-3 py-2">
            <span className="font-medium text-sm">{t("notifications.title")}</span>
            {count > 0 && (
              <button type="button" className="link text-xs" onClick={() => void readAll()}>
                {t("notifications.markAll")}
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-3 py-3 text-base-content/60 text-sm">{t("notifications.empty")}</p>
          ) : (
            <ul className="flex max-h-80 flex-col overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="flex w-full flex-col gap-0.5 rounded-field px-3 py-2 text-left transition-colors hover:bg-base-200"
                    onClick={() => void open(item)}
                  >
                    <span className="flex items-center gap-2">
                      <span className="shrink-0 text-base-content/50">
                        <TypeIcon type={item.type} />
                      </span>
                      {!item.readAt && (
                        <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {t(item.titleKey, item.params)}
                      </span>
                    </span>
                    {item.bodyKey && (
                      <span className="line-clamp-2 text-base-content/60 text-xs">
                        {t(item.bodyKey, item.params)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
