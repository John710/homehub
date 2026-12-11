"use client";

/**
 * HomeHub — icon picker: search the selfh.st/icons collection with variants
 * (regular/light/dark) plus uploading a custom image.
 *
 * The chosen selfh.st icon is downloaded on the server into /api/uploads and stored
 * locally (works offline), so the config gets a relative URL.
 */

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ImageField } from "@/components/image-field";
import { type IconVariant, type SelfhstIcon, selfhstIconUrl } from "@/lib/selfhst";

const inputClass = "input input-sm w-full";
const variantButtonClass = "btn btn-ghost btn-xs";

export function IconPicker({
  value,
  onChange,
  query,
}: {
  value: string;
  onChange: (url: string) => void;
  /** Prefill the search (for example with a guessed image name). */
  query?: string;
}) {
  const t = useTranslations();
  const [q, setQ] = useState(query ?? "");
  const [results, setResults] = useState<SelfhstIcon[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const term = q.trim();
    const id = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/icons?q=${encodeURIComponent(term)}`);
        const data = (await res.json()) as { icons?: SelfhstIcon[] };
        setResults(data.icons ?? []);
      } catch {
        setResults([]);
      }
    }, 250);
    return () => window.clearTimeout(id);
  }, [q]);

  async function install(ref: string, variant: IconVariant) {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/icons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ref, variant }),
      });
      const data = (await res.json()) as { url?: string };
      if (!res.ok || !data.url) throw new Error("not found");
      onChange(data.url);
    } catch {
      setError(t("iconPicker.unavailable"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        className={inputClass}
        placeholder={t("iconPicker.searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {results.length > 0 && (
        <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-box border border-base-300 p-1">
          {results.map((icon) => (
            <li key={icon.ref} className="flex items-center gap-2 rounded-field px-1 py-1">
              {/* biome-ignore lint/performance/noImgElement: preview from the selfh.st CDN */}
              <img src={selfhstIconUrl(icon.ref, "svg")} alt="" className="size-6 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-xs">{icon.name}</span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className={variantButtonClass}
                  disabled={pending}
                  onClick={() => void install(icon.ref, "default")}
                >
                  {t("iconPicker.variantDefault")}
                </button>
                {icon.light && (
                  <button
                    type="button"
                    className={variantButtonClass}
                    disabled={pending}
                    onClick={() => void install(icon.ref, "light")}
                  >
                    {t("iconPicker.variantLight")}
                  </button>
                )}
                {icon.dark && (
                  <button
                    type="button"
                    className={variantButtonClass}
                    disabled={pending}
                    onClick={() => void install(icon.ref, "dark")}
                  >
                    {t("iconPicker.variantDark")}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {error && <span className="text-error text-xs">{error}</span>}
      <ImageField value={value} onChange={onChange} />
    </div>
  );
}
