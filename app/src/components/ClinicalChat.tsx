"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AnamnesisAiAnalysis, ClinicalChatMessage } from "@/lib/database.types";
import { parseChatText, type ChatInline } from "@/lib/clinicalChatText";
import { appendDictated, useDictation } from "@/lib/useDictation";
import { MED_LABEL } from "@/components/AnamnesisAiCard";
import styles from "./ClinicalChat.module.css";

type Props = {
  clinicId: string;
  anamnesisId: string;
  /** Usada só pra sugerir as primeiras perguntas. */
  analysis?: AnamnesisAiAnalysis | null;
  className?: string;
  style?: React.CSSProperties;
};

type StreamEvent =
  | { type: "question"; message: ClinicalChatMessage; remaining: number }
  | { type: "searching" }
  | { type: "delta"; text: string }
  | { type: "done"; message: ClinicalChatMessage }
  | { type: "error"; message: string };

const POLL_MS = 4000;
/** Pergunta salva há menos que isto e sem resposta: ainda está sendo respondida. */
const PENDING_MS = 5 * 60_000;

/** Botão "Tirar dúvida com a IA" — abre o chat por cima da tela, sem perder o que estava sendo preenchido. */
export function ClinicalChat({ className, style, ...props }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className ?? styles.open} style={style} onClick={() => setOpen(true)}>
        💬 Tirar dúvida com a IA
      </button>
      {open && <ChatPanel {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function ChatPanel({ clinicId, anamnesisId, analysis, onClose }: Omit<Props, "className" | "style"> & { onClose: () => void }) {
  const url = `/api/clinics/${clinicId}/anamneses/${anamnesisId}/chat`;
  const [messages, setMessages] = useState<ClinicalChatMessage[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);
  const dictation = useDictation((dictated) => setText((prev) => appendDictated(prev, dictated)));

  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!alive.current) return false;
      if (!res.ok) {
        setError(data?.message ?? "Não deu pra abrir a conversa.");
        return false;
      }
      setMessages(data.messages);
      setRemaining(data.remaining);
      return true;
    } catch {
      if (alive.current) setError("Sem conexão. Tente de novo.");
      return false;
    }
  }, [url]);

  useEffect(() => {
    alive.current = true;
    refresh().then(() => alive.current && setLoaded(true));
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  // Celular bloqueou no meio: a resposta continua saindo no servidor, então
  // espera ela aparecer na conversa.
  const last = messages[messages.length - 1];
  const waiting = !sending && last?.role === "user" && Date.now() - new Date(last.created_at).getTime() < PENDING_MS;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(async () => {
      if (await refresh()) setError(null);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [waiting, refresh]);

  // Trava a rolagem de trás e acompanha a área visível (teclado aberto).
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv || !panelRef.current) return;
      panelRef.current.style.height = `${vv.height}px`;
      panelRef.current.style.top = `${vv.offsetTop}px`;
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      document.body.style.overflow = previous;
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, []);

  // Esc fecha só o chat, não o diálogo do receituário que pode estar atrás.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onCloseRef.current();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending, error]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  async function send(question: string) {
    const q = question.trim();
    if (q.length < 2 || sending || waiting) return;
    setSending(true);
    setError(null);
    setDraft("");
    setSearching(false);
    setText("");
    const failed = (message: string) => {
      setError(message);
      setText((prev) => prev || q);
    };
    let questionId: string | null = null;
    let finished = false;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: q }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        finished = true;
        if (alive.current) failed(data?.message ?? "Não deu pra enviar agora. Tente de novo.");
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done || !alive.current) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === "question") {
            questionId = event.message.id;
            setMessages((prev) => [...prev, event.message]);
            setRemaining(event.remaining);
          } else if (event.type === "searching") {
            setSearching(true);
          } else if (event.type === "delta") {
            setSearching(false);
            setDraft((prev) => prev + event.text);
          } else if (event.type === "done") {
            finished = true;
            setMessages((prev) => [...prev, event.message]);
          } else {
            finished = true;
            setMessages((prev) => prev.filter((m) => m.id !== questionId));
            setRemaining((prev) => (prev === null ? prev : prev + 1));
            failed(event.message);
          }
        }
      }
    } catch {
      // Conexão caiu: tratado abaixo.
    } finally {
      if (alive.current) {
        if (!finished) {
          // Se a pergunta chegou ao servidor, a resposta ainda vai aparecer.
          if (questionId) await refresh();
          else failed("Sem conexão. Tente de novo.");
        }
        setSending(false);
        setDraft("");
        setSearching(false);
      }
    }
  }

  const blocked = remaining === 0;
  const busy = sending || waiting;

  return createPortal(
    // Portal borbulha pelo React: sem isto, tocar aqui fecharia o diálogo de trás.
    <div
      className={styles.overlay}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div ref={panelRef} className={styles.panel} role="dialog" aria-modal="true" aria-label="Dúvidas com a IA">
        <div className={styles.header}>
          <span className={styles.headerText}>
            <strong>💬 Dúvidas com a IA</strong>
            <span>Já conhece a anamnese deste paciente</span>
          </span>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div ref={listRef} className={styles.messages} aria-live="polite">
          {!loaded && <p className={styles.status}>Abrindo a conversa…</p>}
          {loaded && messages.length === 0 && !sending && (
            <>
              <p className={styles.intro}>
                Pergunte sobre este paciente ou sobre qualquer medicamento: substitutos, interações, doses. Quando precisar, a IA pesquisa
                na web e mostra as fontes.
              </p>
              <div className={styles.suggestions}>
                {suggestionsFor(analysis).map((q) => (
                  <button key={q} type="button" onClick={() => send(q)} disabled={busy || blocked}>
                    {q}
                  </button>
                ))}
              </div>
            </>
          )}
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className={styles.question}>
                {m.content}
              </div>
            ) : (
              <div key={m.id} className={styles.answer}>
                <Formatted text={m.content} />
                {m.sources.length > 0 && (
                  <div className={styles.sources}>
                    <strong>Fontes</strong>
                    {m.sources.map((src) => (
                      <a key={src.url} href={src.url} target="_blank" rel="noopener noreferrer">
                        {src.title}
                        <span>{hostOf(src.url)}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )
          )}
          {sending && draft && (
            <div className={styles.answer}>
              <Formatted text={draft} />
            </div>
          )}
          {busy && (searching || !draft) && <p className={styles.status}>{searching ? "🔎 Pesquisando fontes…" : "Pensando na resposta…"}</p>}
          {error && <p className={styles.error}>{error}</p>}
        </div>

        <form
          className={styles.composer}
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!dictation.dictating) send(text);
          }}
        >
          {dictation.dictating && <p className={styles.listening}>● Ouvindo… toque no quadrado pra parar e confira antes de enviar.</p>}
          <div className={styles.row}>
            <textarea
              ref={inputRef}
              className={styles.input}
              rows={1}
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={blocked ? "Limite do mês atingido" : "Escreva ou fale sua dúvida"}
              aria-label="Sua dúvida"
              disabled={blocked}
            />
            {dictation.supported && (
              <button
                type="button"
                className={`${styles.round} ${dictation.dictating ? styles.recording : ""}`}
                onClick={dictation.toggle}
                disabled={blocked || (busy && !dictation.dictating)}
                aria-label={dictation.dictating ? "Parar de ouvir" : "Perguntar falando"}
              >
                {dictation.dictating ? "■" : "🎤"}
              </button>
            )}
            <button
              type="submit"
              className={`${styles.round} ${styles.send}`}
              disabled={busy || blocked || !loaded || dictation.dictating || text.trim().length < 2}
              aria-label="Enviar"
            >
              ➤
            </button>
          </div>
          <p className={styles.note}>
            Apoio à decisão: confira na bula antes de prescrever. Não escreva nome, CPF ou telefone.
            {!dictation.supported && " Pra falar, use o microfone do teclado."}
            {blocked
              ? " As perguntas deste mês acabaram; o chat volta no dia 1º."
              : remaining !== null && remaining <= 20 && (remaining === 1 ? " Resta 1 pergunta neste mês." : ` Restam ${remaining} perguntas neste mês.`)}
          </p>
        </form>
      </div>
    </div>,
    document.body
  );
}

function suggestionsFor(analysis: AnamnesisAiAnalysis | null | undefined): string[] {
  const avoid = (analysis?.medicamentos ?? [])
    .filter((m) => m.situacao === "evitar")
    .map((m) => `O que posso usar no lugar de ${MED_LABEL[m.medicamento]}?`);
  return [
    ...avoid,
    "Os remédios que o paciente toma interagem com o que costumo prescrever?",
    "Qual anestésico é mais seguro para este paciente?",
    "O que devo perguntar ao paciente antes de prescrever?",
  ].slice(0, 4);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function Inline({ parts }: { parts: ChatInline[] }) {
  return <>{parts.map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>))}</>;
}

function Formatted({ text }: { text: string }) {
  return (
    <>
      {parseChatText(text).map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            <Inline parts={b.inline} />
          </p>
        ) : (
          <ul key={i}>
            {b.items.map((item, j) => (
              <li key={j}>
                <Inline parts={item} />
              </li>
            ))}
          </ul>
        )
      )}
    </>
  );
}
