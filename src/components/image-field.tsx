"use client";

/**
 * HomeHub — image field: upload a file, or reuse one that was uploaded before.
 *
 * The uploaded image is stored on the server (/api/uploads) and returned as a relative URL; that is
 * what the config keeps. The gallery below lists every uploaded image, so the same icon is reused
 * instead of being uploaded again (see components/gallery.tsx).
 */

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Gallery, type GalleryItem } from "@/components/gallery";
import { useConfirm } from "@/components/providers/confirm-provider";
import { formatBytes } from "@/lib/format";

interface UploadedFile {
  name: string;
  url: string;
  size: number;
  usedBy: string[];
}

export function ImageField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (url: string) => void;
  label?: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);

  const loadLibrary = useCallback(async () => {
    try {
      const res = await fetch("/api/uploads");
      const data = (await res.json()) as { files?: UploadedFile[] };
      setFiles(data.files ?? []);
    } catch {
      // The library is a convenience; the field still works without it.
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  async function upload(file: File) {
    setPending(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body });
      if (!res.ok) throw new Error("request failed");
      const { url } = (await res.json()) as { url: string };
      onChange(url);
      await loadLibrary();
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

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
      if (selectedName === item.id) onChange("");
      await loadLibrary();
    } catch {
      setError(t("common.genericError"));
    }
  }

  const selectedName = value.split("/").pop() ?? "";
  const items: GalleryItem[] = files.map((file) => ({
    id: file.name,
    url: file.url,
    meta: formatBytes(file.size, locale),
    inUse: file.usedBy.length > 0,
    usedBy: file.usedBy.map((value) => (value === "shared" ? t("gallery.inUse") : value)),
  }));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-field bg-base-200">
          {value ? (
            // biome-ignore lint/performance/noImgElement: our own route serves the image
            <img src={value} alt={label ?? ""} className="size-10 object-contain" />
          ) : (
            <span className="text-base-content/40 text-xs">—</span>
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="file-input file-input-sm max-w-xs"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
            disabled={pending}
          />
          {value && (
            <button
              type="button"
              className="btn btn-ghost btn-xs self-start text-error"
              onClick={() => onChange("")}
            >
              {t("field.removeImage")}
            </button>
          )}
          {error && <span className="text-error text-xs">{error}</span>}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-base-content/60 text-xs">{t("field.uploaded")}</span>
        <div className="max-h-56 overflow-y-auto rounded-box border border-base-300 p-2">
          <Gallery
            items={items}
            selectedId={selectedName}
            onSelect={(item) => onChange(item.url)}
            onDelete={(item) => void remove(item)}
            emptyLabel={t("field.noUploads")}
          />
        </div>
      </div>
    </div>
  );
}
