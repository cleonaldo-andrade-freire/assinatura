"use client";

import { useState } from "react";
import { PatientSearchField } from "@/components/PatientSearchField";
import { PatientAvatar } from "@/components/PatientAvatar";
import { formatBRPhoneLocal } from "@/lib/validation";
import type { CertificateTemplate, PrescriptionTemplate, QuestionTemplate } from "@/lib/database.types";
import { MobileCertificateForm } from "./MobileCertificateForm";
import { MobilePrescriptionForm } from "./MobilePrescriptionForm";
import { MobileAnamnesisForm } from "./MobileAnamnesisForm";
import { IssuedResult, type IssuedDoc } from "./IssuedResult";
import { MobileAppointmentForm } from "./MobileAppointmentForm";
import s from "./mobileApp.module.css";

export type DocKind = "agendamento" | "atestado" | "receituario" | "anamnese";

export interface TodayPatient {
  id: string | null;
  name: string;
  phone: string | null;
  time: string;
}

export interface ChosenPatient {
  id: string | null;
  name: string;
  phone: string | null;
}

const KIND_INFO: Record<DocKind, { icon: string; title: string; sub: string }> = {
  agendamento: { icon: "📅", title: "Agendamento", sub: "Marcar consulta" },
  atestado: { icon: "📋", title: "Atestado", sub: "Comparecimento ou afastamento" },
  receituario: { icon: "💊", title: "Receituário", sub: "Medicamentos e exames" },
  anamnese: { icon: "📝", title: "Anamnese", sub: "Envia o link pelo WhatsApp" },
};

type Stage =
  | { step: "kind" }
  | { step: "patient"; kind: DocKind }
  | { step: "form"; kind: DocKind; patient: ChosenPatient }
  | { step: "issued"; kind: "atestado" | "receituario"; docs: IssuedDoc[]; patientName: string }
  | { step: "sent"; patientName: string }
  | { step: "booked"; patientName: string; scheduledAt: string; backdated: boolean };

/**
 * Emissão no celular em poucos toques: o QUE emitir → PRA QUEM (atendidos
 * hoje no topo) → uma tela só com o essencial → resultado com "Assinar pelo
 * PC de casa" e "Compartilhar". Usa as mesmas APIs do computador.
 */
export function EmitFlow({
  clinicId,
  initialKind,
  todayPatients,
  certificateTemplates,
  prescriptionTemplates,
  questionTemplates,
  initialPatient,
  initialWhen,
  professionalName,
  today,
}: {
  clinicId: string;
  initialKind: DocKind | null;
  todayPatients: TodayPatient[];
  certificateTemplates: CertificateTemplate[];
  prescriptionTemplates: PrescriptionTemplate[];
  questionTemplates: QuestionTemplate[];
  /** Paciente já escolhido (ex.: "Atestado" a partir da agenda) — pula a etapa do paciente. */
  initialPatient: ChosenPatient | null;
  /** Horário já escolhido (ex.: tocar num horário livre da agenda). */
  initialWhen: string | null;
  professionalName: string;
  today: string;
}) {
  const [stage, setStage] = useState<Stage>(
    initialKind && initialPatient
      ? { step: "form", kind: initialKind, patient: initialPatient }
      : initialKind
        ? { step: "patient", kind: initialKind }
        : { step: "kind" }
  );

  if (stage.step === "booked") {
    const day = new Date(stage.scheduledAt).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const when = new Date(stage.scheduledAt).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      weekday: "long",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    return (
      <main className={s.page}>
        <div className={s.successHero}>
          <div className={s.successIcon}>✓</div>
          <strong style={{ fontSize: 18 }}>{stage.backdated ? "Atendimento registrado" : "Consulta agendada"}</strong>
          <p>
            {stage.patientName} — {when}
          </p>
          <p>
            {stage.backdated
              ? "Entrou na agenda como Atendido. Nada foi enviado ao paciente."
              : "O paciente recebe a confirmação pelo WhatsApp, como no computador."}
          </p>
        </div>
        <a href={`/m/agenda?dia=${day}`} className={s.primary} style={{ display: "grid", placeItems: "center", textDecoration: "none" }}>
          Ver a agenda do dia
        </a>
        <div style={{ height: 10 }} />
        <button type="button" className={s.secondary} onClick={() => setStage({ step: "patient", kind: "agendamento" })}>
          Agendar outro paciente
        </button>
      </main>
    );
  }

  if (stage.step === "kind") {
    return (
      <main className={s.page}>
        <h1 className={s.pageTitle}>O que você quer fazer?</h1>
        <div className={s.bigActions}>
          {(Object.keys(KIND_INFO) as DocKind[]).map((k) => (
            <button key={k} type="button" className={s.bigAction} onClick={() => setStage({ step: "patient", kind: k })}>
              <span className={s.bigActionIcon} aria-hidden="true">
                {KIND_INFO[k].icon}
              </span>
              <span>
                <span className={s.bigActionTitle}>{KIND_INFO[k].title}</span>
                <span className={s.bigActionSub}>{KIND_INFO[k].sub}</span>
              </span>
            </button>
          ))}
        </div>
      </main>
    );
  }

  if (stage.step === "patient") {
    return (
      <PatientStep
        clinicId={clinicId}
        kind={stage.kind}
        todayPatients={todayPatients}
        onBack={() => setStage({ step: "kind" })}
        onPick={(patient) => setStage({ step: "form", kind: stage.kind, patient })}
      />
    );
  }

  if (stage.step === "issued") {
    return (
      <IssuedResult
        clinicId={clinicId}
        kind={stage.kind}
        docs={stage.docs}
        patientName={stage.patientName}
        onNew={() => setStage({ step: "kind" })}
      />
    );
  }

  if (stage.step === "sent") {
    return (
      <main className={s.page}>
        <div className={s.successHero}>
          <div className={s.successIcon}>✓</div>
          <strong style={{ fontSize: 18 }}>Anamnese enviada</strong>
          <p>O link foi para o WhatsApp de {stage.patientName}. Você recebe um aviso quando ela for assinada.</p>
        </div>
        <button type="button" className={s.primary} onClick={() => setStage({ step: "kind" })}>
          Emitir outro documento
        </button>
        <div style={{ height: 10 }} />
        <a href="/m" className={s.secondary}>
          Voltar ao início
        </a>
      </main>
    );
  }

  const { kind, patient } = stage;
  const changePatient = () => setStage({ step: "patient", kind });
  return (
    <main className={s.page}>
      <h1 className={s.pageTitle}>{KIND_INFO[kind].title}</h1>
      <div className={s.patientChip}>
        <PatientAvatar clinicId={clinicId} patientId={patient.id} name={patient.name} size={52} tone="brand" />
        <span className={s.patientChipName}>
          {patient.name}
          {patient.phone && (
            <span className={s.rowSub} style={{ fontWeight: 400 }}>
              {formatBRPhoneLocal(patient.phone)}
            </span>
          )}
          {!patient.id && (
            <span className={s.rowSub} style={{ fontWeight: 400 }}>
              Paciente novo — o cadastro é criado ao emitir
            </span>
          )}
        </span>
        <button type="button" className={s.linkBtn} onClick={changePatient}>
          Trocar
        </button>
      </div>
      {kind === "agendamento" && (
        <MobileAppointmentForm
          clinicId={clinicId}
          patient={patient}
          professionalName={professionalName}
          today={today}
          initialWhen={initialWhen}
          onBooked={(scheduledAt, backdated) =>
            setStage({ step: "booked", patientName: patient.name, scheduledAt, backdated })
          }
        />
      )}
      {kind === "atestado" && (
        <MobileCertificateForm
          clinicId={clinicId}
          patient={patient}
          templates={certificateTemplates}
          onIssued={(id) => setStage({ step: "issued", kind: "atestado", docs: [{ id, label: null }], patientName: patient.name })}
        />
      )}
      {kind === "receituario" && (
        <MobilePrescriptionForm
          clinicId={clinicId}
          patient={patient}
          templates={prescriptionTemplates}
          onIssued={(docs) => setStage({ step: "issued", kind: "receituario", docs, patientName: patient.name })}
        />
      )}
      {kind === "anamnese" && (
        <MobileAnamnesisForm
          clinicId={clinicId}
          patient={patient}
          templates={questionTemplates}
          onSent={() => setStage({ step: "sent", patientName: patient.name })}
        />
      )}
    </main>
  );
}

function PatientStep({
  clinicId,
  kind,
  todayPatients,
  onBack,
  onPick,
}: {
  clinicId: string;
  kind: DocKind;
  todayPatients: TodayPatient[];
  onBack: () => void;
  onPick: (p: ChosenPatient) => void;
}) {
  const [name, setName] = useState("");

  return (
    <main className={s.page}>
      <button type="button" className={s.linkBtn} onClick={onBack}>
        ‹ {KIND_INFO[kind].icon} {KIND_INFO[kind].title}
      </button>
      <h1 className={s.pageTitle}>Para qual paciente?</h1>

      {todayPatients.length > 0 && (
        <div className={s.section}>
          <p className={s.sectionLabel}>Atendidos hoje</p>
          <div className={s.list}>
            {todayPatients.map((p) => (
              <button
                key={`${p.id ?? p.name}`}
                type="button"
                className={s.row}
                onClick={() => onPick({ id: p.id, name: p.name, phone: p.phone })}
              >
                <PatientAvatar clinicId={clinicId} patientId={p.id} name={p.name} size={40} />
                <span className={s.rowMain}>
                  <span className={s.rowTitle}>{p.name}</span>
                  <span className={s.rowSub}>
                    {p.time}
                    {p.phone ? ` · ${formatBRPhoneLocal(p.phone)}` : ""}
                  </span>
                </span>
                <span aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={s.section}>
        <p className={s.sectionLabel}>Buscar ou cadastrar</p>
        <PatientSearchField
          clinicId={clinicId}
          name={name}
          label="Nome do paciente"
          onChangeName={setName}
          onSelect={(p) => onPick({ id: p.id, name: p.name, phone: p.phone })}
        />
        {name.trim().length >= 3 && (
          <button
            type="button"
            className={s.secondary}
            style={{ marginTop: 10 }}
            onClick={() => onPick({ id: null, name: name.trim(), phone: null })}
          >
            Continuar com &ldquo;{name.trim()}&rdquo; (paciente novo)
          </button>
        )}
      </div>
    </main>
  );
}
