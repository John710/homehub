"use client";

/** Translated adapter for the shared suite modal. */
import { useTranslations } from "next-intl";
import { DialogShell, type DialogShellProps } from "@/components/ui/dialog-shell";
export function Modal(props: Omit<DialogShellProps, "closeLabel" | "layer" | "role">) {
  const t = useTranslations();
  return <DialogShell {...props} closeLabel={t("common.close")} />;
}
