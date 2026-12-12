"use client";

/** Forward image attachments to Anchor and expose owner-checked download links. */
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ANCHOR_ATTACHMENT_MAX_BYTES, type AnchorAttachment } from "@/lib/anchor-attachments";
import { useServiceData } from "@/lib/use-service-data";

export async function uploadAnchorAttachment(connectionId: string, noteId: string, file: File) {
  if (file.size > ANCHOR_ATTACHMENT_MAX_BYTES) throw new Error("Attachment exceeds 10 MiB");
  const form = new FormData();
  form.set("connectionId", connectionId);
  form.set("noteId", noteId);
  form.set("file", file);
  const response = await fetch("/api/anchor", { method: "POST", body: form });
  const data = (await response.json().catch(() => ({}))) as { message?: string };
  if (!response.ok) throw new Error(data.message ?? "error");
}

export function AnchorAttachments({
  connectionId,
  noteId,
  version,
}: {
  connectionId: string;
  noteId: string;
  version: number;
}) {
  const t = useTranslations();
  const url = `/api/anchor?connectionId=${encodeURIComponent(connectionId)}&noteId=${encodeURIComponent(noteId)}&attachments=1`;
  const { data, error, load } = useServiceData<{ attachments: AnchorAttachment[] }>(url, 30_000);
  useEffect(() => {
    if (version > 0) void load();
  }, [version, load]);
  return (
    <div className="flex shrink-0 flex-wrap gap-1">
      {data?.attachments.map((file) => (
        <a
          key={file.id}
          className="link truncate text-xs"
          href={`${url}&attachmentId=${encodeURIComponent(file.id)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {file.originalFilename || t("anchor.tools.attachment")}
        </a>
      ))}
      {error && <p className="text-error text-xs">{error}</p>}
    </div>
  );
}
