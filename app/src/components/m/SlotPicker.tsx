"use client";

import { useEffect, useState } from "react";
import { brTime, dayChipLabel, nextDays } from "@/lib/mobileAgenda";
import s from "./mobileApp.module.css";

const DAYS_AHEAD = 21;

/**
 * Escolha de dia (botões: Hoje, Amanhã, próximos dias) + horário LIVRE
 * (botões, calculados na hora pelo servidor). Nunca mostra horário ocupado.
 */
export function SlotPicker({
  clinicId,
  today,
  durationMinutes,
  excludeAppointmentId,
  initialDate,
  value,
  onChange,
}: {
  clinicId: string;
  today: string;
  durationMinutes: number;
  excludeAppointmentId?: string;
  initialDate?: string;
  value: string | null;
  onChange: (iso: string | null) => void;
}) {
  const [date, setDate] = useState(initialDate && initialDate >= today ? initialDate : today);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSlots(null);
    setFailed(false);
    const qs = new URLSearchParams({ date, duration: String(durationMinutes) });
    if (excludeAppointmentId) qs.set("exclude", excludeAppointmentId);
    fetch(`/api/clinics/${clinicId}/agenda/free-slots?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (cancelled) return;
        const list: string[] = d.slots ?? [];
        setSlots(list);
        // Horário escolhido que não existe mais nesse dia/duração: limpa.
        if (value && !list.includes(new Date(value).toISOString())) onChange(null);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicId, date, durationMinutes, excludeAppointmentId]);

  const selected = value ? new Date(value).toISOString() : null;

  return (
    <>
      <div className={s.dayChips} role="group" aria-label="Dia">
        {nextDays(today, DAYS_AHEAD).map((d) => (
          <button key={d} type="button" className={s.chip} aria-pressed={d === date} onClick={() => setDate(d)}>
            {dayChipLabel(d, today)}
          </button>
        ))}
      </div>

      {failed ? (
        <p className={s.error}>Não deu pra carregar os horários. Verifique a internet.</p>
      ) : slots === null ? (
        <p className={s.cardHint}>Carregando horários livres…</p>
      ) : slots.length === 0 ? (
        <p className={s.empty} style={{ padding: "12px 0" }}>
          Nenhum horário livre nesse dia. Escolha outro dia.
        </p>
      ) : (
        <div className={s.slotGrid} role="group" aria-label="Horário">
          {slots.map((iso) => (
            <button key={iso} type="button" className={s.chip} aria-pressed={selected === iso} onClick={() => onChange(iso)}>
              {brTime(iso)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
