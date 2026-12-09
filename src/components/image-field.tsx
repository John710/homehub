"use client";

/**
 * HomeHub — поле изображения: загрузка файла вместо указания ссылки.
 *
 * Загруженное изображение сохраняется на сервере (/api/uploads) и возвращается
 * относительным URL; его и хранит конфиг виджета (например, иконка ссылки).
 */

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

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
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-field bg-base-200">
        {value ? (
          // biome-ignore lint/performance/noImgElement: изображение отдаёт наш собственный роут
          <img src={value} alt={label ?? ""} className="size-10 object-cover" />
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
  );
}
