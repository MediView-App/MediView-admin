"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./ui";

/** 접근성 모달(dialog·aria-modal·ESC·바깥 클릭·스크롤 잠금). */
export function Modal({
  open,
  onClose,
  title,
  children,
  labelledById = "modal-title",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  labelledById?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-center bg-black/45 px-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledById}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-lg"
      >
        <h2 id={labelledById} className="text-[18px] font-bold text-content">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

/**
 * 사유 필수 확인 모달. 반려·정지처럼 되돌리기 어려운 조치는 사유 없이 실행할 수 없다.
 * 사유는 서버로 전달되어 감사 로그에 남는다.
 */
export function ReasonModal({
  open,
  title,
  description,
  confirmLabel,
  confirmVariant = "danger",
  reasons = [],
  busy = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  confirmVariant?: "danger" | "primary";
  reasons?: string[];
  busy?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setReason("");
      setTouched(false);
      setTimeout(() => ref.current?.focus(), 40);
    }
  }, [open]);

  const trimmed = reason.trim();
  const valid = trimmed.length >= 2;

  return (
    <Modal open={open} onClose={onClose} title={title}>
      {description ? (
        <p className="text-[14px] leading-6 text-muted">{description}</p>
      ) : null}

      {reasons.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {reasons.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className="rounded-full border border-line px-3 py-1 text-[12px] text-muted transition-colors hover:border-brand hover:text-brand-ink"
            >
              {r}
            </button>
          ))}
        </div>
      ) : null}

      <label className="mt-3 block">
        <span className="mb-1.5 block text-[13px] font-semibold text-muted">
          사유 <span className="text-danger">*</span>
        </span>
        <textarea
          ref={ref}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => setTouched(true)}
          rows={3}
          placeholder="사유를 입력하세요. 상대에게 전달되고 감사 기록에 남습니다."
          className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-[14px] text-content outline-none transition-colors focus:border-brand"
        />
        {touched && !valid ? (
          <span className="mt-1 block text-[12px] text-danger">사유를 2자 이상 입력해 주세요.</span>
        ) : null}
      </label>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          취소
        </Button>
        <Button
          variant={confirmVariant}
          disabled={!valid || busy}
          onClick={() => (valid ? onConfirm(trimmed) : setTouched(true))}
        >
          {busy ? "처리 중…" : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
