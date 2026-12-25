"use client";

import type { AnamnesisAiAnalysis } from "@/lib/database.types";
import { MED_LABEL, STATUS_COLORS, STATUS_LABEL, useAnamnesisAnalysis, type AnamnesisAiSource } from "@/components/AnamnesisAiCard";
import { formatBRDateTime } from "@/lib/date";
import { ClinicalChat } from "@/components/ClinicalChat";
import s from "@/components/m/mobileApp.module.css";

/** Selos dos três medicamentos — usados na análise completa e no atendimento. */
export function MedChips({ analysis }: { analysis: Pick<AnamnesisAiAnalysis, "medicamentos"> }) {
  return (
    <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {analysis.medicamentos.map((m) => (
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
    </span>
  );
}

/** Análise por IA completa na tela da anamnese do app do celular. */
export function MobileAnamnesisAi(props: AnamnesisAiSource) {
  const { analysis, analyzedAt, error, generating, busy, generate } = useAnamnesisAnalysis(props);
  if (!props.signedAt && !props.filled) return null;

  return (
    <div className={s.card} style={{ display: "grid", gap: 10 }}>
      <strong style={{ fontSize: 15.5 }}>✨ Análise da anamnese (IA)</strong>

      {!analysis ? (
        busy ? (
          <p className={s.cardHint} style={{ margin: 0 }}>
            Analisando as respostas do paciente… isso leva até um minuto.
          </p>
        ) : (
          <>
            {error && <p style={{ margin: 0, fontSize: 14, color: "var(--danger)" }}>{error}</p>}
            <button type="button" className={s.primary} onClick={generate} disabled={generating}>
              Gerar análise
            </button>
          </>
        )
      ) : (
        <>
          <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.5 }}>{analysis.perfil}</p>
          <MedChips analysis={analysis} />

          {analysis.alertas.length > 0 && (
            <Block title="Alertas">
              {analysis.alertas.map((a, i) => (
                <li key={i} style={{ color: a.nivel === "alto" ? "var(--danger)" : "var(--warn)" }}>
                  {a.texto}
                </li>
              ))}
            </Block>
          )}

          <Block title="Medicamentos">
            {analysis.medicamentos.map((m) => (
              <li key={m.medicamento}>
                <strong style={{ color: STATUS_COLORS[m.situacao].fg }}>
                  {MED_LABEL[m.medicamento]} — {STATUS_LABEL[m.situacao]}:
                </strong>{" "}
                {m.observacao}
              </li>
            ))}
          </Block>

          {analysis.confirmar.length > 0 && (
            <Block title="Confirmar com o paciente">
              {analysis.confirmar.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </Block>
          )}

          {analysis.sugestoes.length > 0 && (
            <Block title="Sugestões">
              {analysis.sugestoes.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </Block>
          )}

          <p className={s.cardHint} style={{ margin: 0, fontSize: 12 }}>
            Gerada por IA a partir das respostas{analyzedAt ? ` em ${formatBRDateTime(analyzedAt)}` : ""}. Apoio à decisão: confira antes de
            prescrever.
          </p>
          <button type="button" className={s.linkBtn} onClick={generate} disabled={generating} style={{ justifySelf: "start" }}>
            {generating ? "Gerando…" : "Gerar de novo"}
          </button>
          {error && <p style={{ margin: 0, fontSize: 13, color: "var(--danger)" }}>{error}</p>}
        </>
      )}
      <ClinicalChat clinicId={props.clinicId} anamnesisId={props.anamnesisId} analysis={analysis} />
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--ink-soft)", marginBottom: 4 }}>{title}</div>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.5, display: "grid", gap: 4 }}>{children}</ul>
    </div>
  );
}
