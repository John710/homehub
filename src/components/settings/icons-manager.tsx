"use client";

/**
 * HomeHub — the uploaded icons in the settings.
 *
 * Every icon uploaded for a widget, a page or a connection is listed here with a mark when
 * something still uses it; only free icons can be deleted, so a live widget never loses its icon.
 */

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Gallery, type GalleryItem } from "@/components/gallery";
import { useConfirm } from "@/components/providers/confirm-provider";
import { formatBytes } from "@/lib/format";

export interface IconFile {
  name: string;
  url: string;
  size: number;
  /** Where the icon is used ("widget:link", "page:home", ...); empty when it is free. */
  usedBy: string[];
}

export function IconsManager({ initialFiles }: { initialFiles: IconFile[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const confirm = useConfirm();
  const [files, setFiles] = useState(initialFiles);
  const [error, setError] = useState<string | null>(null);

  async function remove(item: GalleryItem) {
    if (!(await confirm({ description: t("gallery.confirmDelete"), danger: true }))) return;
    setError(null);
    try {
      const res = await fetch(`/api/uploads/${item.id}`, { method: "DELETE" });
      if (res.status === 409) {
        setError(t("gallery.inUseError"));
        return;
      }
      if (!res.ok) throw new Error("request failed");
      setFiles((prev) => prev.filter((file) => file.name !== item.id));
    } catch {
      setError(t("common.genericError"));
    }
  }

  const items: GalleryItem[] = files.map((file) => ({
    id: file.name,
    url: file.url,
    meta: formatBytes(file.size, locale),
    inUse: file.usedBy.length > 0,
    usedBy: file.usedBy.map((value) => (value === "shared" ? t("gallery.inUse") : value)),
  }));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-base-content/60 text-sm">{t("settings.icons.hint")}</p>
      {error && <p className="text-error text-sm">{error}</p>}
      <Gallery
        items={items}
        onDelete={(item) => void remove(item)}
        emptyLabel={t("settings.icons.empty")}
      />
    </div>
  );
}
