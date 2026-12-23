"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AnamnesisAiAnalysis, AnamnesisAiMedStatus, AnamnesisAiMedication } from "@/lib/database.types";
import { formatBRDateTime } from "@/lib/date";
import styles from "@/styles/shell.module.css";

export const MED_LABEL: Record<AnamnesisAiMedication, string> = {
  amoxicilina: "Amoxicilina",
  dexametasona: "Dexametasona",
  tylex: "Tylex",
};

export const STATUS_LABEL: Record<AnamnesisAiMedStatus, string> = {
  liberado: "Liberado",
  cautela: "Cautela",
  evitar: "Evitar",
};

export const STATUS_COLORS: Record<AnamnesisAiMedStatus, { fg: string; bg: string }> = {
  liberado: { fg: "var(--brand)", bg: "var(--brand-tint)" },
  cautela: { fg: "var(--warn)", bg: "var(--warn-tint)" },
  evitar: { fg: "var(--danger)", bg: "var(--danger-tint)" },
};

/** Logo depois da assinatura a análise ainda está sendo gerada em segundo plano. */
const FRESH_SIGNATURE_MS = 3 * 60_000;
const POLL_MS = 8_000;

interface Props {
  clinicId: string;
  anamnesisId: string;
  analysis: AnamnesisAiAnalysis | null;
  analyzedAt: string | null;
  error: string | null;
  /** Quando o paciente assinou (null = não assinou). */
  signedAt: string | null;
  /** Respondeu sem assinar — dá pra gerar à mão. */
  filled: boolean;
  /** Versão resumida pra ficha do paciente, com link pra anamnese completa. */
  compact?: boolean;
}

/**
 * Resumo da anamnese feito por IA: perfil, alertas e a situação de
 * amoxicilina, dexametasona e Tylex pra este paciente. Na ficha do paciente
 * aparece compacto, acima das abas; na página da anamnese, completo.
 */
export type AnamnesisAiSource = Omit<Props, "compact">;

/**
 * Estado da análise: a que veio do servidor, a geração à mão ("Gerar de
 * novo"), a espera pela que sai em segundo plano logo após a assinatura e a
 * geração automática pra anamnese assinada que ainda não tem. Usado pelo
 * cartão do painel e pela tela da anamnese no app do celular.
 */
export function useAnamnesisAnalysis({ clinicId, anamnesisId, analysis: initial, analyzedAt: initialAt, error: initialError, signedAt }: AnamnesisAiSource) {
  const router = useRouter();
  const [analysis, setAnalysis] = useState(initial);
  const [analyzedAt, setAnalyzedAt] = useState(initialAt);
  const [error, setError] = useState(initialError);
  const [generating, setGenerating] = useState(false);
  const autoTried = useRef(false);

  useEffect(() => {
    setAnalysis(initial);
    setAnalyzedAt(initialAt);
    setError(initialError);
  }, [initial, initialAt, initialError]);

  const justSigned = !!signedAt && Date.now() - new Date(signedAt).getTime() < FRESH_SIGNATURE_MS;
  const waitingBackground = !analysis && !error && justSigned;

  // Assinatura recente: a análise está saindo em segundo plano — recarrega até chegar.
  useEffect(() => {
    if (!waitingBackground) return;
    const t = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [waitingBackground, router]);

  async function generate() {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/anamneses/${anamnesisId}/analise`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Não deu pra gerar a análise agora.");
        return;
      }
      setAnalysis(data.analysis);
      setAnalyzedAt(data.analyzed_at);
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setGenerating(false);
    }
  }

  // Assinada há mais tempo e sem análise (anamnese antiga ou falha no segundo
  // plano sem registro): gera uma vez ao abrir.
  useEffect(() => {
    if (analysis || error || !signedAt || justSigned || autoTried.current) return;
    autoTried.current = true;
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, error, signedAt, justSigned]);

  /** Sem análise ainda, mas ela está a caminho (gerando agora ou em segundo plano). */
  const busy = !analysis && (generating || waitingBackground || (!error && !!signedAt));
  return { analysis, analyzedAt, error, generating, busy, generate };
}

export function AnamnesisAiCard(props: Props) {
  const { anamnesisId, signedAt, filled, compact } = props;
  const { analysis, analyzedAt, error, generating, busy, generate } = useAnamnesisAnalysis(props);
  const [expanded, setExpanded] = useState(!compact);

  if (!signedAt && !filled) return null;

  const header = (
    <div className={styles.panelHeader} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <p className={styles.panelHeaderTitle} style={{ flex: 1 }}>
        ✨ Análise da anamnese (IA)
      </p>
      {analysis && compact && (
        <button type="button" className={`${styles.btn} ${styles.btnGhost}`} style={{ padding: "4px 10px", fontSize: 12.5 }} onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Recolher" : "Ver detalhes"}
        </button>
      )}
      {compact && (
        <Link href={`/dashboard/anamneses/${anamnesisId}`} className={`${styles.btn} ${styles.btnGhost}`} style={{ padding: "4px 10px", fontSize: 12.5 }}>
          Abrir anamnese
        </Link>
      )}
    </div>
  );

  if (!analysis) {
    return (
      <div className={styles.panel}>
        {header}
        <div className={styles.panelBody}>
          {busy ? (
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-soft)" }}>Analisando as respostas do paciente… isso leva até um minuto.</p>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {error && <span style={{ fontSize: 13.5, color: "var(--danger)" }}>{error}</span>}
              <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={generate} disabled={generating}>
                Gerar análise
              </button>
              {!signedAt && <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>O paciente respondeu, mas ainda não assinou.</span>}
            </div>
          )}
        </div>
      </div>
    );
  }

  const highAlerts = analysis.alertas.filter((a) => a.nivel === "alto");

  return (
    <div className={styles.panel}>
      {header}
      <div className={styles.panelBody} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{analysis.perfil}</p>

        {/* Medicamentos: sempre visíveis, é o que se consulta na hora de prescrever. */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {analysis.medicamentos.map((m) => (
            <span
              key={m.medicamento}
              title={m.observacao}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 600,
                color: STATUS_COLORS[m.situacao].fg,
                background: STATUS_COLORS[m.situacao].bg,
                border: `1px solid ${STATUS_COLORS[m.situacao].fg}`,
              }}
            >
              {MED_LABEL[m.medicamento]}: {STATUS_LABEL[m.situacao]}
            </span>
          ))}
        </div>

        {/* Na ficha recolhida, os alertas graves continuam à vista. */}
        {!expanded && highAlerts.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: "var(--danger)" }}>
            {highAlerts.map((a, i) => (
              <li key={i}>{a.texto}</li>
            ))}
          </ul>
        )}

        {expanded && (
          <>
            {analysis.alertas.length > 0 && (
              <Section title="Alertas">
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.5 }}>
                  {analysis.alertas.map((a, i) => (
                    <li key={i} style={{ color: a.nivel === "alto" ? "var(--danger)" : "var(--warn)" }}>
                      {a.texto}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Medicamentos">
              {analysis.medicamentos.map((m) => (
                <div key={m.medicamento} style={{ fontSize: 13.5, lineHeight: 1.5, padding: "4px 0" }}>
                  <strong style={{ color: STATUS_COLORS[m.situacao].fg }}>
                    {MED_LABEL[m.medicamento]} — {STATUS_LABEL[m.situacao]}:
                  </strong>{" "}
                  {m.observacao}
                </div>
              ))}
            </Section>

            {analysis.confirmar.length > 0 && (
              <Section title="Confirmar com o paciente">
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.5 }}>
                  {analysis.confirmar.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </Section>
            )}

            {analysis.sugestoes.length > 0 && (
              <Section title="Sugestões">
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.5 }}>
                  {analysis.sugestoes.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </Section>
            )}
          </>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12, color: "var(--ink-soft)" }}>
          <span style={{ flex: 1, minWidth: 200 }}>
            Gerada por IA a partir das respostas do paciente{analyzedAt ? ` em ${formatBRDateTime(analyzedAt, "short")}` : ""}. Apoio à
            decisão: confira a anamnese e o quadro clínico antes de prescrever.
          </span>
          {expanded && (
            <button type="button" className={`${styles.btn} ${styles.btnGhost}`} style={{ padding: "4px 10px", fontSize: 12 }} onClick={generate} disabled={generating}>
              {generating ? "Gerando…" : "Gerar de novo"}
            </button>
          )}
        </div>
        {error && <span style={{ fontSize: 12.5, color: "var(--danger)" }}>{error}</span>}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--ink-soft)", marginBottom: 4 }}>{title}</div>
      {children}
    </div>
  );
}
