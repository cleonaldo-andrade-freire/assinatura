"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AnamnesisAiAnalysis } from "@/lib/database.types";
import { ClinicalChat } from "@/components/ClinicalChat";
import { MED_LABEL, STATUS_COLORS, STATUS_LABEL } from "@/components/AnamnesisAiCard";

type Found = { anamnesisId: string; analysis: AnamnesisAiAnalysis | null };

/**
 * Selos da análise por IA da anamnese (Amoxicilina/Dexametasona/Tylex) dentro
 * do "Novo receituário" — à vista na hora de prescrever. Some sozinho quando o
 * paciente não tem anamnese respondida.
 */
export function PrescriptionAiHint({
  clinicId,
  patientId,
  anamnesisHref,
}: {
  clinicId: string;
  patientId: string | null | undefined;
  /** Monta o link pra anamnese (painel ou app do celular). */
  anamnesisHref: (anamnesisId: string) => string;
}) {
  const [found, setFound] = useState<Found | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setFound(null);
    setExpanded(false);
    if (!patientId) return;
    let cancelled = false;
    fetch(`/api/clinics/${clinicId}/patients/${patientId}/anamnese-ia`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.anamnesis_id) return;
        setFound({ anamnesisId: d.anamnesis_id, analysis: (d.analysis as AnamnesisAiAnalysis) ?? null });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [clinicId, patientId]);

  if (!found) return null;
  const href = anamnesisHref(found.anamnesisId);
  const box: React.CSSProperties = {
    border: "1px solid var(--line-soft)",
    borderRadius: 12,
    padding: "10px 12px",
    display: "grid",
    gap: 8,
    fontSize: 13.5,
  };

  if (!found.analysis) {
    return (
      <div style={box}>
        <span>
          ✨ A anamnese deste paciente ainda não tem análise por IA.{" "}
          <Link href={href} target="_blank" style={{ fontWeight: 600 }}>
            Abrir anamnese
          </Link>{" "}
          pra gerar.
        </span>
        <ClinicalChat clinicId={clinicId} anamnesisId={found.anamnesisId} />
      </div>
    );
  }

  const a = found.analysis;
  const high = a.alertas.filter((x) => x.nivel === "alto");

  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong style={{ marginRight: 2 }}>✨ Anamnese (IA):</strong>
        {a.medicamentos.map((m) => (
          <span
            key={m.medicamento}
            style={{
              padding: "3px 9px",
              borderRadius: 999,
              fontSize: 12.5,
              fontWeight: 700,
              color: STATUS_COLORS[m.situacao].fg,
              background: STATUS_COLORS[m.situacao].bg,
              border: `1px solid ${STATUS_COLORS[m.situacao].fg}`,
              whiteSpace: "nowrap",
            }}
          >
            {MED_LABEL[m.medicamento]}: {STATUS_LABEL[m.situacao]}
          </span>
        ))}
      </div>

      {high.map((x, i) => (
        <div key={i} style={{ color: "var(--danger)", fontWeight: 600 }}>
          ⚠️ {x.texto}
        </div>
      ))}

      {expanded && (
        <div style={{ display: "grid", gap: 6 }}>
          {a.medicamentos.map((m) => (
            <div key={m.medicamento}>
              <strong style={{ color: STATUS_COLORS[m.situacao].fg }}>
                {MED_LABEL[m.medicamento]} — {STATUS_LABEL[m.situacao]}:
              </strong>{" "}
              {m.observacao}
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 13 }}>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{ background: "none", border: 0, padding: 0, color: "var(--brand)", fontWeight: 600, cursor: "pointer", font: "inherit" }}
        >
          {expanded ? "Esconder motivos" : "Ver motivos"}
        </button>
        <Link href={href} target="_blank" style={{ fontWeight: 600 }}>
          Abrir anamnese
        </Link>
        <span style={{ color: "var(--ink-soft)" }}>Apoio à decisão — a conduta é do dentista.</span>
      </div>
      <ClinicalChat clinicId={clinicId} anamnesisId={found.anamnesisId} analysis={a} />
    </div>
  );
}
