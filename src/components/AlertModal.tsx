"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";

export type AlertTone = "error" | "success" | "confirm";

interface AlertModalProps {
  open: boolean;
  tone?: AlertTone;
  title: string;
  message?: string | null;
  /** Primary button label. Defaults: "Got it" (error/success), "Confirm" (confirm). */
  confirmLabel?: string;
  /** Secondary button label for confirm tone. Defaults to "Cancel". */
  cancelLabel?: string;
  onConfirm?: () => void;
  onClose: () => void;
}

const TONE_STYLES: Record<
  AlertTone,
  { iconBg: string; icon: typeof AlertTriangle; confirmCls: string }
> = {
  error: {
    iconBg: "bg-red-500/15 text-red-400 ring-red-500/40",
    icon: AlertTriangle,
    confirmCls: "bg-red-600 text-white hover:bg-red-500",
  },
  success: {
    iconBg: "bg-emerald-500/15 text-emerald-400 ring-emerald-500/40",
    icon: CheckCircle2,
    confirmCls: "bg-emerald-500 text-zinc-950 hover:bg-emerald-400",
  },
  confirm: {
    iconBg: "bg-amber-500/15 text-amber-400 ring-amber-500/40",
    icon: AlertTriangle,
    confirmCls: "bg-red-600 text-white hover:bg-red-500",
  },
};

/**
 * Modal alert dialog — replaces inline banner alerts and native
 * `window.alert`/`window.confirm` calls. Backdrop click or Esc dismisses
 * (for confirm dialogs that means "cancel"); the primary button is focused
 * on open and body scroll is locked while the modal is shown.
 */
export function AlertModal({
  open,
  tone = "error",
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onClose,
}: AlertModalProps) {
  const titleId = useId();
  const messageId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const styles = TONE_STYLES[tone];
  const Icon = styles.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      aria-hidden="true"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4 p-6 pb-0">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ring-1 ${styles.iconBg}`}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id={titleId} className="text-base font-extrabold text-white">
              {title}
            </h2>
            {message && (
              <p id={messageId} className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-zinc-300">
                {message}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="shrink-0 rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 p-6">
          {tone === "confirm" && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-zinc-800 px-4 py-2.5 text-sm font-bold text-zinc-200 transition hover:bg-zinc-700"
            >
              {cancelLabel}
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm ?? onClose}
            className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${styles.confirmCls}`}
          >
            {confirmLabel ?? (tone === "confirm" ? "Confirm" : "Got it")}
          </button>
        </div>
      </div>
    </div>
  );
}
