"use client";

import { useCallback, useEffect, useState } from "react";
import type { GoogleReview, GoogleReviewsPage } from "@/lib/googleBusiness";
import { starRatingToNumber } from "@/lib/googleReviews";
import { formatTimestampBR } from "@/lib/date";
import styles from "@/styles/shell.module.css";

const ACCESS_NOT_GRANTED =
  "O Google ainda não liberou o acesso à API do Perfil da Empresa para este sistema. Assim que liberar, as avaliações aparecem aqui.";

function Stars({ n }: { n: number }) {
  return (
    <span aria-label={`${n} de 5 estrelas`} style={{ color: "#f5b301", letterSpacing: 1 }}>
      {"★".repeat(n)}
      <span style={{ color: "var(--line)" }}>{"★".repeat(5 - n)}</span>
    </span>
  );
}

/** Avaliações do Google Perfil da Empresa, com resposta pública pela clínica. */
export function GoogleReviewsList({ clinicId }: { clinicId: string }) {
  const [reviews, setReviews] = useState<GoogleReview[]>([]);
  const [summary, setSummary] = useState<{ average: number | null; total: number } | null>(null);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unanswered">("all");

  const load = useCallback(
    async (pageToken?: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const qs = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : "";
        const res = await fetch(`/api/clinics/${clinicId}/google-business/reviews${qs}`);
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(data?.error === "access_not_granted" ? ACCESS_NOT_GRANTED : "Não foi possível buscar as avaliações no Google.");
          return;
        }
        const page = data as GoogleReviewsPage;
        setReviews((prev) => (pageToken ? [...prev, ...page.reviews] : page.reviews));
        setSummary({ average: page.averageRating, total: page.totalReviewCount });
        setNextPageToken(page.nextPageToken);
      } catch {
        setError("Sem conexão. Tente de novo.");
      } finally {
        setLoading(false);
      }
    },
    [clinicId]
  );

  useEffect(() => {
    load();
  }, [load]);

  function updateReply(name: string, reply: GoogleReview["reviewReply"]) {
    setReviews((prev) => prev.map((r) => (r.name === name ? { ...r, reviewReply: reply } : r)));
  }

  const visible = filter === "unanswered" ? reviews.filter((r) => !r.reviewReply) : reviews;
  const unanswered = reviews.filter((r) => !r.reviewReply).length;

  return (
    <div>
      {summary && (
        <div className={styles.statGrid} style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{summary.average ? summary.average.toFixed(1).replace(".", ",") : "—"}</div>
            <div className={styles.statLabel}>Nota média no Google</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{summary.total}</div>
            <div className={styles.statLabel}>Avaliações no total</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{unanswered}</div>
            <div className={styles.statLabel}>Sem resposta (das carregadas)</div>
          </div>
        </div>
      )}

      {reviews.length > 0 && (
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <button
            type="button"
            className={`${styles.btn} ${filter === "all" ? styles.btnPrimary : styles.btnGhost}`}
            onClick={() => setFilter("all")}
          >
            Todas
          </button>
          <button
            type="button"
            className={`${styles.btn} ${filter === "unanswered" ? styles.btnPrimary : styles.btnGhost}`}
            onClick={() => setFilter("unanswered")}
          >
            Sem resposta
          </button>
        </div>
      )}

      {error && <p style={{ fontSize: 13.5, color: "var(--danger)" }}>{error}</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {visible.map((r) => (
          <ReviewCard key={r.name} clinicId={clinicId} review={r} onReplyChange={updateReply} />
        ))}
      </div>

      {!loading && !error && visible.length === 0 && (
        <p className={styles.emptyState}>{filter === "unanswered" ? "Todas as avaliações já têm resposta." : "Nenhuma avaliação ainda."}</p>
      )}
      {loading && <p className={styles.hint}>Carregando avaliações…</p>}
      {!loading && nextPageToken && (
        <button type="button" className={`${styles.btn} ${styles.btnGhost}`} style={{ marginTop: 12 }} onClick={() => load(nextPageToken)}>
          Carregar mais
        </button>
      )}
    </div>
  );
}

function ReviewCard({
  clinicId,
  review: r,
  onReplyChange,
}: {
  clinicId: string;
  review: GoogleReview;
  onReplyChange: (name: string, reply: GoogleReview["reviewReply"]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(r.reviewReply?.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(method: "PUT" | "DELETE") {
    if (method === "DELETE" && !confirm("Apagar a resposta da clínica no Google?")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/google-business/reviews/reply`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(method === "PUT" ? { reviewName: r.name, comment: text } : { reviewName: r.name }),
      });
      if (!res.ok) {
        setError("O Google não aceitou. Tente de novo.");
        return;
      }
      onReplyChange(r.name, method === "PUT" ? { comment: text.trim(), updateTime: new Date().toISOString() } : undefined);
      if (method === "DELETE") setText("");
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  const stars = starRatingToNumber(r.starRating);

  return (
    <div className={styles.panel} style={{ marginBottom: 0 }}>
      <div className={styles.panelBody}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          {r.reviewer.profilePhotoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r.reviewer.profilePhotoUrl} alt="" width={32} height={32} style={{ borderRadius: "50%" }} referrerPolicy="no-referrer" />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ fontSize: 14 }}>{r.reviewer.isAnonymous ? "Anônimo" : r.reviewer.displayName || "Usuário do Google"}</strong>
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
              <Stars n={stars} /> · {formatTimestampBR(r.createTime)}
            </div>
          </div>
        </div>
        {r.comment ? (
          <p style={{ fontSize: 14, margin: "6px 0 0", whiteSpace: "pre-wrap" }}>{r.comment}</p>
        ) : (
          <p className={styles.hint} style={{ margin: "6px 0 0" }}>
            Só a nota, sem comentário.
          </p>
        )}

        {r.reviewReply && !editing && (
          <div style={{ marginTop: 10, padding: "10px 12px", background: "var(--surface-sunken)", borderRadius: 8, fontSize: 13.5 }}>
            <div style={{ fontWeight: 700, fontSize: 12.5, color: "var(--brand)", marginBottom: 4 }}>
              Resposta da clínica · {formatTimestampBR(r.reviewReply.updateTime)}
            </div>
            <div style={{ whiteSpace: "pre-wrap" }}>{r.reviewReply.comment}</div>
          </div>
        )}

        {editing ? (
          <div style={{ marginTop: 10 }}>
            <textarea
              className={styles.input}
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={4000}
              placeholder="Escreva a resposta — ela aparece publicamente no Google, em nome da clínica."
              autoFocus
            />
            <p className={styles.hint} style={{ margin: "6px 0 0" }}>
              Resposta pública. Não cite procedimento, diagnóstico ou dado de saúde do paciente.
            </p>
            {error && <p style={{ fontSize: 13, color: "var(--danger)" }}>{error}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" disabled={busy || !text.trim()} onClick={() => send("PUT")} className={`${styles.btn} ${styles.btnPrimary}`}>
                {busy ? "Publicando…" : "Publicar resposta"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setText(r.reviewReply?.comment ?? "");
                }}
                className={`${styles.btn} ${styles.btnGhost}`}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" onClick={() => setEditing(true)} className={`${styles.btn} ${styles.btnGhost}`}>
              {r.reviewReply ? "Editar resposta" : "Responder"}
            </button>
            {r.reviewReply && (
              <button type="button" disabled={busy} onClick={() => send("DELETE")} className={`${styles.btn} ${styles.btnGhost}`}>
                Apagar resposta
              </button>
            )}
            {error && <span style={{ fontSize: 13, color: "var(--danger)" }}>{error}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
