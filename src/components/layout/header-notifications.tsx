"use client";
import { useLocale, useTranslations } from "next-intl";
/** HomeHub notification keys, icons and API transport. */
import { useCallback } from "react";
import { NotificationBell, type NotificationFeed } from "@/components/layout/notification-bell";
import { TypeIcon } from "@/components/layout/notification-icons";
import { useRouter } from "@/i18n/navigation";
import { shellLabels } from "@/lib/shell-types";

interface Item {
  id: string;
  type: string;
  titleKey: string;
  params: Record<string, string | number>;
  bodyKey: string | null;
  href: string | null;
  readAt: number | null;
  createdAt: number;
}
export function HeaderNotifications() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const load = useCallback(
    async (signal: AbortSignal): Promise<NotificationFeed> => {
      const response = await fetch("/api/notifications?limit=20", { signal });
      if (!response.ok) throw new Error("Cannot load notifications");
      const data = (await response.json()) as { notifications: Item[]; unreadCount: number };
      const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
      return {
        unread: data.unreadCount,
        items: data.notifications.map((item) => ({
          id: item.id,
          title: t(item.titleKey, item.params),
          body: item.bodyKey ? t(item.bodyKey, item.params) : null,
          href: item.href,
          read: item.readAt !== null,
          when: format.format(new Date(item.createdAt)),
          icon: <TypeIcon type={item.type} />,
        })),
      };
    },
    [t, locale],
  );
  const markRead = useCallback(async (id: string | number | null) => {
    const response = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(id === null ? { all: true } : { id }),
    });
    if (!response.ok) throw new Error("Cannot mark notifications");
  }, []);
  return (
    <NotificationBell
      labels={shellLabels(useTranslations("shell"))}
      load={load}
      markRead={markRead}
      navigate={(href) => router.push(href)}
    />
  );
}
