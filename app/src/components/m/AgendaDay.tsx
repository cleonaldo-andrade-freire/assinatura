"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PatientAvatar } from "@/components/PatientAvatar";
import { APPOINTMENT_STATUS_LABEL, isCancelled } from "@/lib/appointments";
import { brTime, dayChipLabel, type TimelineItem } from "@/lib/mobileAgenda";
import { formatBRPhoneLocal } from "@/lib/validation";
import type { Appointment, AppointmentStatus } from "@/lib/database.types";
import { BottomSheet } from "./BottomSheet";
import { SlotPicker } from "./SlotPicker";
import { ReviewRequestForm } from "@/components/reviews/ReviewRequestForm";
import s from "./mobileApp.module.css";

const STATUS_BADGE: Record<AppointmentStatus, string> = {
  agendado: s.badgeNeutral,
  confirmado: s.badgeOk,
  em_atendimento: s.badgeAttend,
  atendido: s.badgeInfo,
  faltou: s.badgeDanger,
  cancelado_paciente: s.badgeDanger,
  cancelado_dentista: s.badgeDanger,
};

const SHORT_LABEL: Partial<Record<AppointmentStatus, string>> = {
  confirmado: "Confirmado ✓",
  cancelado_paciente: "Cancelado",
  cancelado_dentista: "Cancelado",
};

/** Próximo início de slot de 30 min a partir de `iso` (o "Livre" de hoje começa em "agora"). */
function ceilToSlot(iso: string): string {
  const t = new Date(iso).getTime();
  const step = 30 * 60_000;
  return new Date(Math.ceil(t / step) * step).toISOString();
}

/**
 * Agenda do dia no celular: foto, nome, horário e status de cada paciente,
 * faixas livres com "Agendar" e, ao tocar num paciente, as ações grandes
 * (atendido, faltou, remarcar, cancelar, WhatsApp, emitir documento).
 */
export function AgendaDay({
  clinicId,
  today,
  items,
}: {
  clinicId: string;
  today: string;
  items: TimelineItem[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Appointment | null>(null);

  // Mantém a agenda em dia com o que a recepção muda no computador.
  useEffect(() => {
    const refresh = () => document.visibilityState === "visible" && router.refresh();
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  if (items.length === 0) {
    return <p className={s.empty}>Nenhum paciente neste dia.</p>;
  }

  return (
    <>
      <div className={s.list}>
        {items.map((item) => {
          if (item.type === "free") {
            const when = ceilToSlot(item.from);
            return (
              <a key={`free-${item.from}`} href={`/m/emitir?tipo=agendamento&quando=${encodeURIComponent(when)}`} className={s.freeRow}>
                <span>
                  Livre {brTime(item.from)}–{brTime(item.to)}
                </span>
                <strong>+ Agendar</strong>
              </a>
            );
          }
          if (item.type === "rental") {
            return (
              <div key={`rent-${item.from}`} className={s.rentalRow}>
                🔑 Sala alugada {brTime(item.from)}–{brTime(item.to)}
              </div>
            );
          }
          const a = item.appointment;
          return (
            <button
              key={a.id}
              type="button"
              className={`${s.apptRow} ${isCancelled(a.status) ? s.apptCancelled : ""}`}
              onClick={() => setSelected(a)}
            >
              <span className={s.apptTime}>{brTime(a.scheduled_at)}</span>
              <PatientAvatar clinicId={clinicId} patientId={a.patient_id} name={a.patient_name} size={42} />
              <span className={s.rowMain}>
                <span className={s.rowTitle}>
                  {a.patient_name}
                  {a.urgent && <span className={s.urgentDot}>● urgente</span>}
                </span>
                <span className={s.rowSub}>{a.duration_minutes} min</span>
              </span>
              <span className={`${s.badge} ${STATUS_BADGE[a.status]}`}>{SHORT_LABEL[a.status] ?? APPOINTMENT_STATUS_LABEL[a.status]}</span>
            </button>
          );
        })}
      </div>

      <BottomSheet open={!!selected} onClose={() => setSelected(null)}>
        {selected && (
          <AppointmentActions
            key={selected.id}
            clinicId={clinicId}
            today={today}
            appointment={selected}
            onDone={() => {
              setSelected(null);
              router.refresh();
            }}
          />
        )}
      </BottomSheet>
    </>
  );
}

function AppointmentActions({
  clinicId,
  today,
  appointment: a,
  onDone,
}: {
  clinicId: string;
  today: string;
  appointment: Appointment;
  onDone: () => void;
}) {
  const [view, setView] = useState<"main" | "cancel" | "reschedule" | "review">("main");
  const [newTime, setNewTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendingConfirmation, setSendingConfirmation] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [reviewSent, setReviewSent] = useState(false);
  const cancelled = isCancelled(a.status);

  /** Mesma mensagem (com o link de confirmar/cancelar) do botão do computador.
   * Envio manual, um toque por vez — nada automático. */
  async function sendConfirmation() {
    setSendingConfirmation(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/appointments/${a.id}/resend`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          data?.error === "send_failed"
            ? "Falha ao enviar — confira se o WhatsApp da clínica está conectado."
            : data?.error === "not_pending"
              ? "Esta consulta não está mais aguardando confirmação."
              : "Não deu certo. Tente de novo."
        );
        return;
      }
      setConfirmationSent(true);
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSendingConfirmation(false);
    }
  }

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/appointments/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message || "Não deu certo. Tente de novo.");
        return;
      }
      onDone();
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  /** Marca "em atendimento" (a recepção vê no computador) e abre a tela do atendimento. */
  async function startAttendance() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/appointments/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "em_atendimento" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.message || "Não deu certo. Tente de novo.");
        setBusy(false);
        return;
      }
      window.location.href = `/m/atendimento/${a.id}`;
    } catch {
      setError("Sem conexão. Tente de novo.");
      setBusy(false);
    }
  }

  const phoneDigits = a.patient_phone?.replace(/\D/g, "") ?? "";
  const emitHref = (tipo: string) => `/m/emitir?tipo=${tipo}&agendamento=${a.id}`;

  return (
    <>
      <div className={s.sheetHeader}>
        <PatientAvatar clinicId={clinicId} patientId={a.patient_id} name={a.patient_name} size={56} tone="brand" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: "block", fontSize: 17 }}>{a.patient_name}</strong>
          <span className={s.rowSub}>
            {brTime(a.scheduled_at)} · {a.duration_minutes} min
            {a.patient_phone ? ` · ${formatBRPhoneLocal(a.patient_phone)}` : ""}
          </span>
          <span className={`${s.badge} ${STATUS_BADGE[a.status]}`} style={{ display: "inline-block", marginTop: 6 }}>
            {APPOINTMENT_STATUS_LABEL[a.status]}
          </span>
        </div>
      </div>

      {error && <div className={s.error}>{error}</div>}
      {confirmationSent && <div className={s.success}>✓ Confirmação enviada pelo WhatsApp.</div>}
      {reviewSent && <div className={s.success}>✓ Pedido de avaliação enviado pelo WhatsApp.</div>}

      {view === "main" && (
        <>
          {!cancelled && (
            <div className={s.actionGrid}>
              {(a.status === "agendado" || a.status === "confirmado") && (
                <>
                  <button type="button" className={`${s.actionBtn} ${s.actionBtnPrimary}`} disabled={busy} onClick={startAttendance}>
                    ▶ Iniciar atendimento
                  </button>
                  <button type="button" className={s.actionBtn} disabled={busy} onClick={() => patch({ status: "atendido" })}>
                    ✓ Atendido
                  </button>
                  <button type="button" className={s.actionBtn} disabled={busy} onClick={() => patch({ status: "faltou" })}>
                    ✕ Faltou
                  </button>
                </>
              )}
              {a.status === "agendado" && phoneDigits && (
                <button
                  type="button"
                  className={s.actionBtn}
                  disabled={busy || sendingConfirmation || confirmationSent}
                  onClick={sendConfirmation}
                >
                  {sendingConfirmation ? "Enviando…" : confirmationSent ? "✓ Confirmação enviada" : "📲 Enviar confirmação"}
                </button>
              )}
              {a.status === "em_atendimento" && (
                <>
                  <a href={`/m/atendimento/${a.id}`} className={`${s.actionBtn} ${s.actionBtnPrimary}`}>
                    ▶ Continuar atendimento
                  </a>
                  <button type="button" className={s.actionBtn} disabled={busy} onClick={() => patch({ status: "atendido" })}>
                    ✓ Atendido (sem registrar)
                  </button>
                </>
              )}
              {a.status === "atendido" && phoneDigits && (
                <button type="button" className={s.actionBtn} disabled={busy || reviewSent} onClick={() => setView("review")}>
                  {reviewSent ? "✓ Avaliação pedida" : "⭐ Pedir avaliação no Google"}
                </button>
              )}
              {(a.status === "atendido" || a.status === "faltou") && (
                <button type="button" className={s.actionBtn} disabled={busy} onClick={() => patch({ status: "agendado" })}>
                  ↺ Voltar para agendado
                </button>
              )}
              <button type="button" className={s.actionBtn} disabled={busy} onClick={() => setView("reschedule")}>
                📅 Remarcar
              </button>
            </div>
          )}

          {cancelled && (
            <div className={s.actionGrid}>
              <button type="button" className={`${s.actionBtn} ${s.actionBtnPrimary}`} onClick={() => setView("reschedule")}>
                📅 Reagendar
              </button>
            </div>
          )}

          <div className={s.actionGrid}>
            <a href={emitHref("atestado")} className={s.actionBtn}>
              📋 Atestado
            </a>
            <a href={emitHref("receituario")} className={s.actionBtn}>
              💊 Receituário
            </a>
            {a.patient_id && (
              <a href={`/m/paciente/${a.patient_id}/fotos`} className={s.actionBtn}>
                📷 Fotos
              </a>
            )}
            {phoneDigits && (
              <a href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noreferrer" className={s.actionBtn}>
                💬 WhatsApp
              </a>
            )}
            {!cancelled && (
              <button type="button" className={`${s.actionBtn} ${s.actionBtnDanger}`} onClick={() => setView("cancel")}>
                Cancelar consulta
              </button>
            )}
          </div>
        </>
      )}

      {view === "review" && (
        <>
          <p style={{ fontWeight: 700, margin: "0 0 10px" }}>Pedir avaliação no Google</p>
          <ReviewRequestForm
            clinicId={clinicId}
            appointmentId={a.id}
            classes={{ input: s.field, hint: s.cardHint, primary: s.primary, ghost: s.linkBtn, error: s.error, actions: s.reviewActions }}
            onSent={() => {
              setReviewSent(true);
              setView("main");
            }}
            onCancel={() => setView("main")}
          />
        </>
      )}

      {view === "cancel" && (
        <>
          <p style={{ fontWeight: 700, margin: "0 0 10px" }}>Quem cancelou?</p>
          <div className={s.actionGrid}>
            <button type="button" className={`${s.actionBtn} ${s.actionBtnDanger}`} disabled={busy} onClick={() => patch({ status: "cancelado_paciente" })}>
              O paciente
            </button>
            <button type="button" className={`${s.actionBtn} ${s.actionBtnDanger}`} disabled={busy} onClick={() => patch({ status: "cancelado_dentista" })}>
              A clínica
            </button>
          </div>
          <p className={s.cardHint}>O horário fica livre. Nenhuma mensagem é enviada ao paciente.</p>
          <button type="button" className={s.linkBtn} onClick={() => setView("main")}>
            ‹ Voltar
          </button>
        </>
      )}

      {view === "reschedule" && (
        <>
          <p style={{ fontWeight: 700, margin: "0 0 10px" }}>Novo dia e horário</p>
          <SlotPicker
            clinicId={clinicId}
            today={today}
            durationMinutes={a.duration_minutes}
            excludeAppointmentId={a.id}
            initialDate={new Date(a.scheduled_at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}
            value={newTime}
            onChange={setNewTime}
          />
          <p className={s.cardHint} style={{ margin: "12px 0" }}>
            O paciente recebe a mensagem de remarcação pelo WhatsApp, como no computador.
          </p>
          <button
            type="button"
            className={s.primary}
            disabled={busy || !newTime}
            onClick={() =>
              patch({ scheduled_at: newTime, ...(cancelled || a.status === "faltou" ? { status: "agendado" } : {}) })
            }
          >
            {busy
              ? "Remarcando…"
              : newTime
                ? `Remarcar para ${dayChipLabel(new Date(newTime).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }), today).toLowerCase()} às ${brTime(newTime)}`
                : "Escolha um horário"}
          </button>
          <button type="button" className={s.linkBtn} onClick={() => setView("main")}>
            ‹ Voltar
          </button>
        </>
      )}
    </>
  );
}
