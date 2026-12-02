"use client";

import { useEffect, type ReactNode } from "react";
import s from "./mobileApp.module.css";

/** Painel que sobe de baixo (alcance do polegar). Fecha tocando fora. */
export function BottomSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;
  return (
    <>
      <div className={s.sheetBackdrop} onClick={onClose} aria-hidden="true" />
      <div className={s.sheet} role="dialog" aria-modal="true">
        <div className={s.sheetHandle} />
        {children}
      </div>
    </>
  );
}
