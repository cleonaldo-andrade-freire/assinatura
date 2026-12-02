"use client";

import { useEffect, useState } from "react";
import { LocationSelect, defaultLocationId, useClinicLocations } from "@/components/LocationSelect";
import { formatBRPhoneLocal, isValidBRPhone, toE164BR } from "@/lib/validation";
import type { QuestionTemplate } from "@/lib/database.types";
import type { ChosenPatient } from "./EmitFlow";
import s from "./mobileApp.module.css";

/** Anamnese no celular: modelo já escolhido, confere o WhatsApp e envia. */
export function MobileAnamnesisForm({
  clinicId,
  patient,
  templates,
  onSent,
}: {
  clinicId: string;
  patient: ChosenPatient;
  templates: QuestionTemplate[];
  onSent: () => void;
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [phone, setPhone] = useState(patient.phone ? formatBRPhoneLocal(patient.phone) : "");
  const locations = useClinicLocations(clinicId);
  const [locationId, setLocationId] = useState("");
  useEffect(() => {
    if (locations) setLocationId(defaultLocationId(locations));
  }, [locations]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (templates.length === 0) {
    return (
      <div className={s.card}>
        Nenhum modelo de anamnese cadastrado. Crie um na versão completa (menu ⋯ → Abrir versão completa → Anamneses).
      </div>
    );
  }

  async function submit() {
    setError(null);
    if (!isValidBRPhone(phone)) {
      setError("Confira o WhatsApp do paciente (DDD + número).");
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/anamnesis/send-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: patient.name,
          patient_phone: toE164BR(phone),
          template_id: templateId,
          patient_id: patient.id ?? undefined,
          location_id: locationId || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message || "Não foi possível enviar o link. Tente de novo.");
        return;
      }
      onSent();
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {error && <div className={s.error}>{error}</div>}

      {templates.length > 1 && (
        <div className={s.section}>
          <p className={s.sectionLabel}>Modelo</p>
          <div className={s.chips}>
            {templates.map((t) => (
              <button key={t.id} type="button" className={s.chip} aria-pressed={templateId === t.id} onClick={() => setTemplateId(t.id)}>
                {t.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={s.section}>
        <p className={s.sectionLabel}>WhatsApp do paciente</p>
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

      {locations && locations.length > 1 && (
        <div className={s.section}>
          <LocationSelect locations={locations} value={locationId} onChange={setLocationId} allowNone />
        </div>
      )}

      <div className={s.stickyActions}>
        <button type="button" className={s.primary} disabled={sending || !templateId} onClick={submit}>
          {sending ? "Enviando…" : "Enviar pelo WhatsApp"}
        </button>
      </div>
    </>
  );
}
