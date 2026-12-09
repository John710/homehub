"use client";

/**
 * HomeHub — стилизованные окна подтверждения.
 *
 * `useConfirm()` возвращает функцию `confirm({...}) => Promise<boolean>`, которая рисует
 * модальное окно на daisyUI и резолвится в true/false — вместо нативных window.confirm.
 */

import { useTranslations } from "next-intl";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface ConfirmOptions {
  title?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Красная (опасная) кнопка подтверждения — для удаления. */
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm должен вызываться внутри ConfirmProvider");
  return ctx;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const [state, setState] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    setState(options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function close(result: boolean) {
    setState(null);
    resolver.current?.(result);
    resolver.current = null;
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <div className="modal modal-open" role="dialog" aria-modal="true">
          <div className="modal-box">
            {state.title && <h3 className="font-semibold text-lg">{state.title}</h3>}
            <p className="py-2 text-sm">{state.description}</p>
            <div className="modal-action">
              <button type="button" className="btn btn-ghost" onClick={() => close(false)}>
                {state.cancelLabel ?? t("common.cancel")}
              </button>
              <button
                type="button"
                className={cn("btn", state.danger ? "btn-error" : "btn-primary")}
                onClick={() => close(true)}
              >
                {state.confirmLabel ?? t("common.confirm")}
              </button>
            </div>
          </div>
          <button
            type="button"
            className="modal-backdrop"
            aria-label={t("common.close")}
            onClick={() => close(false)}
          >
            close
          </button>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
