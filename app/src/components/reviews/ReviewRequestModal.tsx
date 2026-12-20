"use client";

import { createPortal } from "react-dom";
import { useEscapeToClose } from "@/lib/useEscapeToClose";
import { ReviewRequestForm } from "@/components/reviews/ReviewRequestForm";
import uiStyles from "@/components/ui/ui.module.css";
import styles from "@/styles/shell.module.css";

/** Modal do computador para pedir avaliação no Google ao paciente do agendamento. */
export function ReviewRequestModal({
  open,
  clinicId,
  appointmentId,
  onClose,
  onSent,
}: {
  open: boolean;
  clinicId: string;
  appointmentId: string;
  onClose: () => void;
  onSent: () => void;
}) {
  useEscapeToClose(onClose, open);
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className={uiStyles.overlay} onClick={onClose}>
      <div className={uiStyles.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3 className={uiStyles.dialogTitle} style={{ marginBottom: 14 }}>
          Pedir avaliação no Google
        </h3>
        <ReviewRequestForm
          clinicId={clinicId}
          appointmentId={appointmentId}
          classes={{
            field: styles.field,
            label: styles.label,
            input: styles.input,
            hint: styles.hint,
            primary: `${styles.btn} ${styles.btnPrimary}`,
            ghost: `${styles.btn} ${styles.btnGhost}`,
            error: styles.hint,
          }}
          onSent={onSent}
          onCancel={onClose}
        />
      </div>
    </div>,
    document.body
  );
}
