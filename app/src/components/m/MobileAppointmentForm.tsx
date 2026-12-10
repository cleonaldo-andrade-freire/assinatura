"use client";

import { useState } from "react";
import { formatBRPhoneLocal, isValidBRPhone, toE164BR } from "@/lib/validation";
import { brTime, dayChipLabel } from "@/lib/mobileAgenda";
import { buildDaySlotTimes } from "@/lib/appointments";
import type { ChosenPatient } from "./EmitFlow";
import { SlotPicker } from "./SlotPicker";
import s from "./mobileApp.module.css";

/**
 * Novo agendamento no celular: duração → dia → horário livre → Agendar.
 * Mesma API e mesma regra do computador (o paciente recebe a mensagem de
 * confirmação pelo WhatsApp da clínica).
 *
 * "Já foi atendido" = registro retroativo, igual ao do computador: libera
 * data/horário no passado (o dia inteiro, 00:00–23:30, por causa da urgência
 * noturna), entra como Atendido e não envia nada pro paciente.
 */
export function MobileAppointmentForm({
  clinicId,
  patient,
  professionalName,
  today,
  initialWhen,
  onBooked,
}: {
  clinicId: string;
  patient: ChosenPatient;
  professionalName: string;
  today: string;
  initialWhen: string | null;
  onBooked: (scheduledAt: string, backdated: boolean) => void;
}) {
  const [duration, setDuration] = useState(30);
  const [when, setWhen] = useState<string | null>(initialWhen);
  const [backdated, setBackdated] = useState(false);
  const [pastDate, setPastDate] = useState(today);
  const [pastTime, setPastTime] = useState("");
  // Só horários que já passaram: é registro de algo que aconteceu.
  const pastSlots = buildDaySlotTimes(pastDate, 0, 24).filter((iso) => new Date(iso).getTime() <= Date.now());
  const effectiveWhen = backdated ? (pastSlots.includes(pastTime) ? pastTime : null) : when;
  const [phone, setPhone] = useState(patient.phone ? formatBRPhoneLocal(patient.phone) : "");
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialDate = initialWhen
    ? new Date(initialWhen).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
    : undefined;

  async function submit() {
    setError(null);
    if (!isValidBRPhone(phone)) {
      setError("Confira o celular do paciente (DDD + número).");
      return;
    }
    if (!effectiveWhen) {
      setError("Escolha um horário.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/appointments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduled_at: effectiveWhen,
          duration_minutes: duration,
          professional_name: professionalName,
          patient_id: patient.id ?? null,
          patient_name: patient.name,
          patient_phone: toE164BR(phone),
          notes: notes.trim() || undefined,
          backdated: backdated || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message || (backdated ? "Não foi possível registrar. Tente de novo." : "Não foi possível agendar. Tente de novo."));
        return;
      }
      onBooked(effectiveWhen, backdated);
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSending(false);
    }
  }

  const whenLabel = effectiveWhen
    ? `${dayChipLabel(new Date(effectiveWhen).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }), today).toLowerCase()} às ${brTime(effectiveWhen)}`
    : null;

  return (
    <>
      {error && <div className={s.error}>{error}</div>}

      <div className={s.section}>
        <div className={s.segmented} role="group" aria-label="Tipo">
          <button type="button" aria-pressed={!backdated} onClick={() => setBackdated(false)}>
            Marcar consulta
          </button>
          <button type="button" aria-pressed={backdated} onClick={() => setBackdated(true)}>
            Já foi atendido
          </button>
        </div>
        {backdated && (
          <p className={s.cardHint}>
            Registro retroativo (ex.: urgência lançada depois). Entra como <strong>Atendido</strong> e não envia nada
            pro paciente.
          </p>
        )}
      </div>

      {!patient.phone && (
        <div className={s.section}>
          <p className={s.sectionLabel}>Celular do paciente</p>
          <input
            className={s.field}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="(79) 99999-9999"
            value={phone}
            onChange={(e) => setPhone(formatBRPhoneLocal(e.target.value))}
          />
        </div>
      )}

      <div className={s.section}>
        <p className={s.sectionLabel}>Duração</p>
        <div className={s.segmented} role="group" aria-label="Duração">
          {[30, 60, 90].map((d) => (
            <button key={d} type="button" aria-pressed={duration === d} onClick={() => setDuration(d)}>
              {d} min
            </button>
          ))}
        </div>
      </div>

      {backdated ? (
        <>
          <div className={s.section}>
            <p className={s.sectionLabel}>Dia do atendimento</p>
            <input
              type="date"
              className={s.field}
              value={pastDate}
              max={today}
              onChange={(e) => setPastDate(e.target.value || today)}
            />
          </div>
          <div className={s.section}>
            <p className={s.sectionLabel}>Horário</p>
            {pastSlots.length === 0 ? (
              <p className={s.cardHint}>Nenhum horário desse dia já passou. Escolha outro dia.</p>
            ) : (
              <select className={s.field} value={effectiveWhen ?? ""} onChange={(e) => setPastTime(e.target.value)}>
                <option value="">Selecione…</option>
                {pastSlots.map((iso) => (
                  <option key={iso} value={iso}>
                    {brTime(iso)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </>
      ) : (
        <div className={s.section}>
          <p className={s.sectionLabel}>Dia e horário</p>
          <SlotPicker
            clinicId={clinicId}
            today={today}
            durationMinutes={duration}
            initialDate={initialDate}
            value={when}
            onChange={setWhen}
          />
        </div>
      )}

      <div className={s.section}>
        {showNotes ? (
          <>
            <p className={s.sectionLabel}>Observação (opcional)</p>
            <textarea className={s.field} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </>
        ) : (
          <button type="button" className={s.linkBtn} onClick={() => setShowNotes(true)}>
            + Observação
          </button>
        )}
      </div>

      <div className={s.stickyActions}>
        <button type="button" className={s.primary} disabled={sending || !effectiveWhen} onClick={submit}>
          {backdated
            ? sending
              ? "Registrando…"
              : whenLabel
                ? `Registrar atendimento ${whenLabel}`
                : "Escolha um horário"
            : sending
              ? "Agendando…"
              : whenLabel
                ? `Agendar ${whenLabel}`
                : "Escolha um horário"}
        </button>
      </div>
    </>
  );
}
