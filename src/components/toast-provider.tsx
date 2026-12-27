"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useLocale } from "@/components/locale-provider";

type ToastKind = "success" | "error" | "info";
type ToastItem = { id: number; message: string; kind: ToastKind };
type ToastApi = {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer != null) window.clearTimeout(timer);
    timers.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const show = useCallback((message: string, kind: ToastKind) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const id = ++nextId.current;
    setItems((current) => [...current.slice(-3), { id, message: trimmed, kind }]);
    timers.current.set(id, window.setTimeout(() => dismiss(id), 4800));
  }, [dismiss]);

  const success = useCallback((message: string) => show(message, "success"), [show]);
  const error = useCallback((message: string) => show(message, "error"), [show]);
  const info = useCallback((message: string) => show(message, "info"), [show]);
  const api = useMemo<ToastApi>(() => ({ success, error, info }), [success, error, info]);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-viewport" aria-label={t("common.notifications")} aria-live="polite" aria-relevant="additions text">
        {items.map((item) => {
          const Icon = item.kind === "success" ? CheckCircle2 : item.kind === "error" ? AlertCircle : Info;
          const colors = item.kind === "success"
            ? "border-[var(--line-strong)] bg-[var(--bg-elev)] text-[var(--ink)]"
            : item.kind === "error"
              ? "border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--ink)]"
              : "border-[var(--line-strong)] bg-[var(--bg-elev)] text-[var(--ink)]";
          const iconColor = item.kind === "error" ? "text-[var(--brand-ink)]" : "text-[var(--link)]";
          return (
            <div key={item.id} role={item.kind === "error" ? "alert" : "status"} className={`toast-enter relative flex items-center gap-3 overflow-hidden rounded-[var(--radius-sm)] border px-4 py-3 shadow-[var(--shadow-soft)] ${colors}`}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-xs)] border border-[var(--line)] bg-white/[0.03]">
                <Icon className={`h-[17px] w-[17px] ${iconColor}`} aria-hidden="true" />
              </span>
              <p className="min-w-0 flex-1 text-[13px] font-medium leading-relaxed tracking-[0.005em]">{item.message}</p>
              <button type="button" onClick={() => dismiss(item.id)} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[var(--ink-dim)] transition hover:bg-white/[0.07] hover:text-[var(--ink)] active:scale-95" aria-label={t("common.closeNotification")}>
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside ToastProvider");
  return value;
}
