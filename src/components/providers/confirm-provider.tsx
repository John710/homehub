"use client";

/** Translated adapter for the shared suite confirmation queue. */
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SharedConfirmProvider } from "@/components/ui/confirm-dialog";

export { type ConfirmOptions, useConfirm } from "@/components/ui/confirm-dialog";
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const t = useTranslations();
  return (
    <SharedConfirmProvider
      labels={{
        confirm: t("common.confirm"),
        cancel: t("common.cancel"),
        close: t("common.close"),
      }}
    >
      {children}
    </SharedConfirmProvider>
  );
}
