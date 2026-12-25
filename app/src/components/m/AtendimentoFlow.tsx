"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PixCharge } from "@/components/PixCharge";
import { PatientAvatar } from "@/components/PatientAvatar";
import { appendDictated, useDictation } from "@/lib/useDictation";
import { ClinicalChat } from "@/components/ClinicalChat";
import { compressImage } from "@/lib/imageCompress";
import { formatMoneyDisplay } from "@/lib/money";
import { formatCPF, isValidCPF } from "@/lib/validation";
import type { Treatment, TreatmentDebit } from "@/lib/database.types";
import { BottomSheet } from "./BottomSheet";
import { MedChips } from "@/components/m/MobileAnamnesisAi";
import type { AnamnesisAiAnalysis } from "@/lib/database.types";
import s from "./mobileApp.module.css";

export interface CatalogItem {
  id: string;
  name: string;
  price: number;
  specialty: string | null;
  favorite: boolean;
}

const MAX_PHOTOS = 5;
const PAYMENT_CHOICES = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito"];

const money = (v: number) => `R$ ${formatMoneyDisplay(v)}`;
const label = (t: Treatment) => `${t.treatment_name}${t.tooth_region ? ` — ${t.tooth_region}` : ""}`;

interface Draft {
  selected: string[];
  finalize: boolean;
  text: string;
  textTouched: boolean;
  payment: string | null;
}

/**
 * Atendimento no celular, de cima pra baixo numa tela só: o que foi feito
 * (com "+ procedimento" da tabela de preços), evolução (voz + "Organizar
 * texto" com IA), fotos (câmera ou galeria, reduzidas no aparelho),
 * pagamento e — ao concluir — assinatura do paciente com o dedo, ali mesmo.
 * Grava pela mesma API do "Registrar atendimento" do computador, que também
 * marca a consulta como atendida.
 */
export function AtendimentoFlow({
  clinicId,
  appointmentId,
  today,
  patient,
  initialTreatments,
  initialDebits,
  catalog,
  priceTableName,
  consentConfigured,
  anamnesis = null,
}: {
  clinicId: string;
  appointmentId: string;
  today: string;
  patient: { id: string; name: string; cpf: string | null; phone: string | null };
  initialTreatments: Treatment[];
  initialDebits: TreatmentDebit[];
  catalog: CatalogItem[];
  priceTableName: string | null;
  consentConfigured: boolean;
  /** Última anamnese respondida do paciente, se houver. */
  /** Última anamnese respondida; `analysis` = análise por IA, quando já existe. */
  anamnesis?: { id: string; filledAt: string; analysis: AnamnesisAiAnalysis | null } | null;
}) {
  const draftKey = `m:atend:${appointmentId}`;
  const [treatments, setTreatments] = useState(initialTreatments);
  const [debits, setDebits] = useState(initialDebits);
  const [selected, setSelected] = useState<string[]>(initialTreatments.length === 1 ? [initialTreatments[0].id] : []);
  const [finalize, setFinalize] = useState(true);
  const [text, setText] = useState("");
  const [textTouched, setTextTouched] = useState(false);
  const [undoText, setUndoText] = useState<string | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [payment, setPayment] = useState<string | null>(null);
  // Parceria: repasse acontece logo após o procedimento — vem marcado.
  const [partnerTransferDone, setPartnerTransferDone] = useState(true);
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [evolutionId, setEvolutionId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const restored = useRef(false);

  const dictation = useDictation((dictated) => {
    setTextTouched(true);
    setText((prev) => appendDictated(prev, dictated));
  });

  // Rascunho: uma ligação no meio do atendimento não pode apagar o que foi escrito.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as Draft;
      setSelected(d.selected.filter((id) => initialTreatments.some((t) => t.id === id)));
      setFinalize(d.finalize);
      setText(d.text);
      setTextTouched(d.textTouched);
      setPayment(d.payment);
    } catch {
      /* rascunho corrompido: ignora */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored.current || evolutionId) return;
    const d: Draft = { selected, finalize, text, textTouched, payment };
    localStorage.setItem(draftKey, JSON.stringify(d));
  }, [draftKey, selected, finalize, text, textTouched, payment, evolutionId]);

  const selectedTreatments = useMemo(() => treatments.filter((t) => selected.includes(t.id)), [treatments, selected]);
  const openAmount = useMemo(
    () => debits.filter((d) => d.treatment_id && selected.includes(d.treatment_id)).reduce((sum, d) => sum + Number(d.amount), 0),
    [debits, selected]
  );

  // Texto começa pronto a partir dos procedimentos marcados, até a dentista mexer nele.
  useEffect(() => {
    if (textTouched) return;
    setText(selectedTreatments.length ? `Realizado: ${selectedTreatments.map(label).join("; ")}.` : "");
  }, [selectedTreatments, textTouched]);

  function toggle(id: string) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const room = MAX_PHOTOS - photos.length;
    const picked = Array.from(files).slice(0, room);
    const compressed = await Promise.all(picked.map((f) => compressImage(f)));
    setPhotos((cur) => [...cur, ...compressed.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function organize() {
    if (text.trim().length < 3) return;
    setOrganizing(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/ai/organize-evolution`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, procedures: selectedTreatments.map(label) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.text) {
        setError(data?.message || "Não deu pra organizar agora. O texto continua como estava.");
        return;
      }
      setUndoText(text);
      setText(data.text);
      setTextTouched(true);
    } catch {
      setError("Sem conexão. O texto continua como estava.");
    } finally {
      setOrganizing(false);
    }
  }

  async function submit() {
    setError(null);
    if (selected.length === 0) {
      setError("Marque ao menos um procedimento (ou adicione um).");
      return;
    }
    if (!text.trim()) {
      setError("Escreva ou fale a evolução.");
      return;
    }
    dictation.stop();
    setSending(true);
    try {
      const form = new FormData();
      form.append(
        "payload",
        JSON.stringify({
          treatment_ids: selected,
          evolution_date: today,
          evolution_text: text.trim(),
          finalize,
          notify_patient: false,
          payment_method: openAmount > 0 ? payment : null,
          partner_transfer_done: selectedTreatments.some((t) => t.partner_id) ? partnerTransferDone : false,
          appointment_id: appointmentId,
        })
      );
      for (const p of photos) {
        form.append("images", p.file);
        form.append("new_image_descriptions", "");
      }
      const res = await fetch(`/api/clinics/${clinicId}/patients/${patient.id}/atendimento`, { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message || "Não foi possível registrar o atendimento. Nada foi gravado — tente de novo.");
        return;
      }
      localStorage.removeItem(draftKey);
      setEvolutionId(data.evolution.id);
      window.scrollTo({ top: 0 });
    } catch {
      setError("Sem conexão. Nada foi gravado — tente de novo.");
    } finally {
      setSending(false);
    }
  }

  if (evolutionId) {
    return (
      <SignatureStep
        clinicId={clinicId}
        evolutionId={evolutionId}
        patient={patient}
        consentConfigured={consentConfigured}
        paid={openAmount > 0 && !!payment ? `${money(openAmount)} recebido no ${payment}` : null}
      />
    );
  }

  return (
    <main className={s.page}>
      <div className={s.patientChip}>
        <PatientAvatar clinicId={clinicId} patientId={patient.id} name={patient.name} size={52} tone="brand" />
        <span className={s.patientChipName}>
          {patient.name}
          <span className={s.rowSub} style={{ fontWeight: 400 }}>
            Atendimento de hoje
          </span>
        </span>
      </div>

      {anamnesis && (
        <a
          href={`/m/anamneses/${anamnesis.id}?voltar=${encodeURIComponent(`/m/atendimento/${appointmentId}`)}`}
          className={s.row}
          style={{ marginBottom: 14 }}
        >
          <span style={{ fontSize: 22 }} aria-hidden="true">
            📝
          </span>
          <span className={s.rowMain}>
            <span className={s.rowTitle}>Ver anamnese</span>
            <span className={s.rowSub}>
              Respondida em{" "}
              {new Date(anamnesis.filledAt).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
                dateStyle: "short",
                timeStyle: "short",
              })}
            </span>
            {/* Resumo da análise por IA: o que se consulta na hora de prescrever. */}
            {anamnesis.analysis && (
              <span style={{ display: "grid", gap: 6, marginTop: 8 }}>
                <MedChips analysis={anamnesis.analysis} />
                {anamnesis.analysis.alertas
                  .filter((a) => a.nivel === "alto")
                  .map((a, i) => (
                    <span key={i} style={{ fontSize: 13, color: "var(--danger)", fontWeight: 600 }}>
                      ⚠️ {a.texto}
                    </span>
                  ))}
              </span>
            )}
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}
      {anamnesis && (
        <div style={{ marginBottom: 14 }}>
          <ClinicalChat clinicId={clinicId} anamnesisId={anamnesis.id} analysis={anamnesis.analysis} />
        </div>
      )}

      {error && <div className={s.error}>{error}</div>}

      {/* 1. Procedimentos */}
      <div className={s.section}>
        <p className={s.sectionLabel}>1. O que foi feito hoje</p>
        <div className={s.list}>
          {treatments.length === 0 && <p className={s.cardHint}>Nenhum tratamento em aberto. Adicione o procedimento feito hoje.</p>}
          {treatments.map((t) => (
            <button key={t.id} type="button" className={s.row} onClick={() => toggle(t.id)} aria-pressed={selected.includes(t.id)}>
              <span style={{ fontSize: 22 }} aria-hidden="true">
                {selected.includes(t.id) ? "☑" : "☐"}
              </span>
              <span className={s.rowMain}>
                <span className={s.rowTitle} style={{ whiteSpace: "normal" }}>
                  {label(t)}
                </span>
              </span>
              <span className={s.rowSub}>{money(Number(t.price))}</span>
            </button>
          ))}
          <button type="button" className={s.freeRow} onClick={() => setAdding(true)} style={{ background: "transparent", font: "inherit" }}>
            <span>Procedimento feito hoje que não está aqui?</span>
            <strong>+ Adicionar</strong>
          </button>
        </div>
        {selected.length > 0 && (
          <div className={s.segmented} style={{ marginTop: 10 }} role="group" aria-label="Situação do tratamento">
            <button type="button" aria-pressed={!finalize} onClick={() => setFinalize(false)}>
              Continua em tratamento
            </button>
            <button type="button" aria-pressed={finalize} onClick={() => setFinalize(true)}>
              Concluído
            </button>
          </div>
        )}
      </div>

      {/* 2. Evolução */}
      <div className={s.section}>
        <p className={s.sectionLabel}>2. Evolução</p>
        <textarea
          className={s.field}
          rows={6}
          value={text}
          onChange={(e) => {
            setTextTouched(true);
            setText(e.target.value);
          }}
          placeholder="Fale ou escreva o que foi feito…"
        />
        <div className={s.actionGrid} style={{ marginTop: 8, marginBottom: 0 }}>
          {dictation.supported ? (
            <button
              type="button"
              className={`${s.actionBtn} ${dictation.dictating ? s.actionBtnDanger : ""}`}
              onClick={dictation.toggle}
            >
              {dictation.dictating ? "● Gravando — toque pra parar" : "🎤 Falar"}
            </button>
          ) : (
            <span className={s.cardHint} style={{ alignSelf: "center" }}>
              🎤 Toque no texto e use o microfone do teclado
            </span>
          )}
          <button type="button" className={s.actionBtn} disabled={organizing || text.trim().length < 3} onClick={organize}>
            {organizing ? "Organizando…" : "✨ Organizar texto"}
          </button>
        </div>
        {undoText !== null && (
          <button
            type="button"
            className={s.linkBtn}
            onClick={() => {
              setText(undoText);
              setUndoText(null);
            }}
          >
            ↺ Desfazer organização
          </button>
        )}
      </div>

      {/* 3. Fotos */}
      <div className={s.section}>
        <p className={s.sectionLabel}>
          3. Fotos ({photos.length}/{MAX_PHOTOS})
        </p>
        {photos.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 10 }}>
            {photos.map((p, i) => (
              <div key={p.url} style={{ position: "relative" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={`Foto ${i + 1}`} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 12 }} />
                <button
                  type="button"
                  aria-label="Remover foto"
                  onClick={() => setPhotos((cur) => cur.filter((x) => x.url !== p.url))}
                  style={{ position: "absolute", top: 4, right: 4, width: 32, height: 32, borderRadius: "50%", border: 0, background: "rgba(0,0,0,0.6)", color: "#fff", fontSize: 16 }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        {photos.length < MAX_PHOTOS && (
          <>
            {/* Sem "capture": o iPhone pergunta "Tirar foto" ou "Fototeca". */}
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => addPhotos(e.target.files)} />
            <button type="button" className={s.secondary} onClick={() => fileInput.current?.click()}>
              📷 Tirar foto ou escolher da galeria
            </button>
          </>
        )}
      </div>

      {/* 4. Pagamento */}
      {openAmount > 0 && (
        <div className={s.section}>
          <p className={s.sectionLabel}>4. Pagamento — {money(openAmount)} em aberto</p>
          <div className={s.chips}>
            {PAYMENT_CHOICES.map((m) => (
              <button key={m} type="button" className={s.chip} aria-pressed={payment === m} onClick={() => setPayment(m)}>
                {m}
              </button>
            ))}
            <button type="button" className={s.chip} aria-pressed={payment === null} onClick={() => setPayment(null)}>
              Fica em aberto
            </button>
          </div>
          {payment === "Pix" && (
            <div style={{ marginTop: 10 }}>
              <PixCharge clinicId={clinicId} amount={openAmount} patientId={patient.id} compact />
            </div>
          )}
          <p className={s.cardHint}>Recebe o valor integral. Pagamento parcial: pelo computador.</p>
        </div>
      )}

      {selectedTreatments.some((t) => t.partner_id) && (
        <div className={s.section}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={partnerTransferDone}
              onChange={(e) => setPartnerTransferDone(e.target.checked)}
              style={{ width: 20, height: 20, accentColor: "var(--brand)" }}
            />
            Repasse ao parceiro feito
          </label>
        </div>
      )}

      <div className={s.stickyActions}>
        <button type="button" className={s.primary} disabled={sending} onClick={submit}>
          {sending ? "Salvando…" : "Concluir atendimento"}
        </button>
      </div>

      <BottomSheet open={adding} onClose={() => setAdding(false)}>
        {adding && (
          <AddProcedure
            clinicId={clinicId}
            patientId={patient.id}
            catalog={catalog}
            priceTableName={priceTableName}
            onAdded={(t) => {
              setTreatments((cur) => [...cur, t]);
              setSelected((cur) => [...cur, t.id]);
              // O débito nasce junto com o tratamento, com o mesmo valor.
              setDebits((cur) => [
                ...cur,
                { id: `novo-${t.id}`, treatment_id: t.id, amount: Number(t.price), status: "aberto" } as TreatmentDebit,
              ]);
              setAdding(false);
            }}
          />
        )}
      </BottomSheet>
    </main>
  );
}

/** "+ Adicionar procedimento" a partir da tabela de preços padrão. */
function AddProcedure({
  clinicId,
  patientId,
  catalog,
  priceTableName,
  onAdded,
}: {
  clinicId: string;
  patientId: string;
  catalog: CatalogItem[];
  priceTableName: string | null;
  onAdded: (t: Treatment) => void;
}) {
  const [query, setQuery] = useState("");
  const [item, setItem] = useState<CatalogItem | null>(null);
  const [tooth, setTooth] = useState("");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const results = (q ? catalog.filter((i) => i.name.toLowerCase().includes(q)) : catalog.filter((i) => i.favorite)).slice(0, 12);

  async function save() {
    if (!item) return;
    const value = Number(price.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(value) || value < 0) {
      setError("Confira o valor.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/patients/${patientId}/treatments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          treatment_name: item.name,
          tooth_region: tooth.trim() || null,
          price: value,
          price_table_name: priceTableName,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message || "Não deu pra adicionar. Tente de novo.");
        return;
      }
      onAdded(data.treatment as Treatment);
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSaving(false);
    }
  }

  if (item) {
    return (
      <>
        <p style={{ fontWeight: 700, margin: "0 0 12px" }}>{item.name}</p>
        {error && <div className={s.error}>{error}</div>}
        <p className={s.sectionLabel}>Dente / região (opcional)</p>
        <input className={s.field} inputMode="numeric" placeholder="Ex.: 36" value={tooth} onChange={(e) => setTooth(e.target.value)} />
        <p className={s.sectionLabel} style={{ marginTop: 12 }}>
          Valor (R$)
        </p>
        <input className={s.field} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        <div style={{ height: 14 }} />
        <button type="button" className={s.primary} disabled={saving} onClick={save}>
          {saving ? "Adicionando…" : "Adicionar ao atendimento"}
        </button>
        <button type="button" className={s.linkBtn} onClick={() => setItem(null)}>
          ‹ Escolher outro
        </button>
      </>
    );
  }

  return (
    <>
      <p style={{ fontWeight: 700, margin: "0 0 10px" }}>Adicionar procedimento</p>
      <input
        className={s.field}
        placeholder="Buscar na tabela de preços…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      <p className={s.cardHint} style={{ margin: "8px 0" }}>
        {q ? `${results.length} resultado(s)` : "Favoritos da tabela — digite pra buscar todos"}
      </p>
      <div className={s.list}>
        {results.map((i) => (
          <button
            key={i.id}
            type="button"
            className={s.row}
            onClick={() => {
              setItem(i);
              setPrice(formatMoneyDisplay(i.price));
            }}
          >
            <span className={s.rowMain}>
              <span className={s.rowTitle} style={{ whiteSpace: "normal" }}>
                {i.name}
              </span>
              {i.specialty && <span className={s.rowSub}>{i.specialty}</span>}
            </span>
            <span className={s.rowSub}>{money(i.price)}</span>
          </button>
        ))}
        {results.length === 0 && <p className={s.empty}>Nada encontrado na tabela.</p>}
      </div>
    </>
  );
}

/** Depois de salvar: o paciente assina com o dedo agora (ou pelo WhatsApp, ou depois). */
function SignatureStep({
  clinicId,
  evolutionId,
  patient,
  consentConfigured,
  paid,
}: {
  clinicId: string;
  evolutionId: string;
  patient: { id: string; name: string; cpf: string | null; phone: string | null };
  consentConfigured: boolean;
  paid: string | null;
}) {
  const [cpf, setCpf] = useState("");
  const [busy, setBusy] = useState<"presencial" | "whatsapp" | null>(null);
  const [sentWhatsApp, setSentWhatsApp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsCpf = !patient.cpf;

  async function signHere() {
    setError(null);
    if (needsCpf && !isValidCPF(cpf)) {
      setError("Confira o CPF do paciente.");
      return;
    }
    setBusy("presencial");
    try {
      const res = await fetch(`/api/clinics/${clinicId}/treatment-evolutions/${evolutionId}/assinatura-presencial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf: needsCpf ? cpf : undefined, return_to: "/m/agenda" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) {
        setError(data?.message || "Não deu pra abrir a assinatura.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  async function sendWhatsApp() {
    setError(null);
    if (needsCpf && !isValidCPF(cpf)) {
      setError("Informe o CPF do paciente — ele confirma a identidade pelo CPF ao assinar.");
      return;
    }
    setBusy("whatsapp");
    try {
      if (needsCpf) {
        const saved = await fetch(`/api/clinics/${clinicId}/patients/${patient.id}/cpf`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cpf }),
        });
        if (!saved.ok) {
          setError("Não deu pra salvar o CPF. Confira e tente de novo.");
          return;
        }
      }
      const res = await fetch(`/api/clinics/${clinicId}/treatment-evolutions/${evolutionId}/solicitar-assinatura`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message || "Não deu pra enviar. Confira CPF e celular do paciente no cadastro, pelo computador.");
        return;
      }
      setSentWhatsApp(true);
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className={s.page}>
      <div className={s.successHero}>
        <div className={s.successIcon}>✓</div>
        <strong style={{ fontSize: 18 }}>Atendimento registrado</strong>
        <p>{patient.name} — consulta marcada como atendida.</p>
        {paid && <p>💰 {paid}</p>}
      </div>

      {error && <div className={s.error}>{error}</div>}

      {consentConfigured ? (
        <div className={s.card}>
          <p style={{ fontWeight: 700, margin: "0 0 4px" }}>✍️ Assinatura do paciente</p>
          <p className={s.cardHint} style={{ margin: "0 0 12px" }}>
            Passe o celular para o paciente: ele confirma o CPF, lê a evolução e assina com o dedo.
          </p>
          {needsCpf && (
            <>
              <p className={s.sectionLabel}>CPF do paciente</p>
              <input
                className={s.field}
                inputMode="numeric"
                placeholder="000.000.000-00"
                value={cpf}
                onChange={(e) => setCpf(formatCPF(e.target.value))}
                style={{ marginBottom: 12 }}
              />
            </>
          )}
          <button type="button" className={s.primary} disabled={busy !== null} onClick={signHere}>
            {busy === "presencial" ? "Abrindo…" : "Paciente assina agora"}
          </button>
          <div style={{ height: 10 }} />
          <button type="button" className={s.secondary} disabled={busy !== null || sentWhatsApp} onClick={sendWhatsApp}>
            {sentWhatsApp ? "✓ Link enviado pelo WhatsApp" : busy === "whatsapp" ? "Enviando…" : "Enviar link pelo WhatsApp"}
          </button>
        </div>
      ) : (
        <p className={s.cardHint}>
          Para coletar a assinatura do paciente, configure o termo de consentimento em Configurações, pelo computador.
        </p>
      )}

      <div style={{ height: 10 }} />
      <a href="/m/agenda" className={s.secondary}>
        {consentConfigured ? "Assinar depois — voltar à agenda" : "Voltar à agenda"}
      </a>
    </main>
  );
}
