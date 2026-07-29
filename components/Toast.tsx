"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type ToastTone = "default" | "success" | "danger";
type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
};

type ToastInput = {
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
};

const ToastCtx = createContext<(t: ToastInput) => void>(() => {});

/** 조치 결과 알림 + 실행취소(Undo) 를 담는 토스트. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (t: ToastInput) => {
      seq.current += 1;
      const id = seq.current;
      const item: ToastItem = {
        id,
        message: t.message,
        tone: t.tone ?? "default",
        actionLabel: t.actionLabel,
        onAction: t.onAction,
      };
      setItems((prev) => [...prev, item]);
      const duration = t.duration ?? (t.onAction ? 6000 : 3500);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), duration),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[120] flex flex-col items-center gap-2 p-4">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-3 rounded-xl border px-4 py-3 text-[14px] shadow-lg ${
              t.tone === "success"
                ? "border-status-safe-bg bg-status-safe-bg text-status-safe-ink"
                : t.tone === "danger"
                ? "border-status-critical-bg bg-status-critical-bg text-status-critical-ink"
                : "border-line bg-content text-canvas"
            }`}
          >
            <span className="font-medium">{t.message}</span>
            {t.actionLabel && t.onAction ? (
              <button
                onClick={() => {
                  t.onAction?.();
                  dismiss(t.id);
                }}
                className="rounded-md px-2 py-0.5 font-bold underline underline-offset-2"
              >
                {t.actionLabel}
              </button>
            ) : null}
            <button
              onClick={() => dismiss(t.id)}
              aria-label="닫기"
              className="opacity-60 transition-opacity hover:opacity-100"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}
