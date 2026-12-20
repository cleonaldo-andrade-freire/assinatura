"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { GoogleLocation } from "@/lib/googleBusiness";
import styles from "@/styles/shell.module.css";

const ACCESS_NOT_GRANTED =
  "O Google ainda não liberou o acesso à API do Perfil da Empresa para este sistema. Assim que liberar, as avaliações aparecem aqui sozinhas.";

/** Conectar / escolher perfil / desconectar a conta Google dona do Perfil da Empresa. */
export function GoogleConnectionPanel({
  clinicId,
  configured,
  connection,
}: {
  clinicId: string;
  /** GOOGLE_CLIENT_ID/SECRET presentes no servidor. */
  configured: boolean;
  connection: { email: string | null; locationTitle: string | null; hasLocation: boolean } | null;
}) {
  const router = useRouter();
  const [locations, setLocations] = useState<GoogleLocation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const needsLocation = !!connection && !connection.hasLocation;

  useEffect(() => {
    if (!needsLocation) return;
    fetch(`/api/clinics/${clinicId}/google-business/location`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error === "access_not_granted" ? ACCESS_NOT_GRANTED : "Não foi possível listar os perfis do Google.");
        setLocations(d.locations as GoogleLocation[]);
      })
      .catch((e: Error) => setError(e.message));
  }, [clinicId, needsLocation]);

  async function choose(locationName: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/google-business/location`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locationName }),
      });
      if (!res.ok) {
        setError("Não foi possível escolher esse perfil.");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!confirm("Desconectar a conta Google? As avaliações deixam de aparecer aqui (no Google nada muda).")) return;
    setBusy(true);
    try {
      await fetch(`/api/clinics/${clinicId}/google-business`, { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!configured) {
    return (
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: 0 }}>
        A conexão com o Google ainda não foi ativada no servidor (faltam as credenciais do Google Cloud). O pedido de avaliação pelo
        WhatsApp já funciona sem isso.
      </p>
    );
  }

  if (!connection) {
    return (
      <div>
        <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: "0 0 12px" }}>
          Conecte a conta Google que administra o Perfil da Empresa para ver as avaliações aqui e responder sem sair do sistema.
        </p>
        <a href={`/api/clinics/${clinicId}/google-business/connect`} className={`${styles.btn} ${styles.btnPrimary}`}>
          Conectar conta Google
        </a>
      </div>
    );
  }

  return (
    <div>
      <p style={{ fontSize: 13.5, margin: "0 0 10px" }}>
        Conectado{connection.email ? <> como <strong>{connection.email}</strong></> : null}
        {connection.locationTitle ? <> · perfil <strong>{connection.locationTitle}</strong></> : null}
      </p>

      {needsLocation && !error && (
        <div style={{ marginBottom: 12 }}>
          {!locations ? (
            <p className={styles.hint}>Buscando os perfis da conta…</p>
          ) : locations.length === 0 ? (
            <p style={{ fontSize: 13.5, color: "var(--danger)" }}>
              Esta conta Google não administra nenhum Perfil da Empresa. Desconecte e entre com a conta certa.
            </p>
          ) : (
            <>
              <p style={{ fontSize: 13.5, fontWeight: 600, margin: "0 0 8px" }}>Qual é o perfil da clínica?</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {locations.map((l) => (
                  <button
                    key={l.locationName}
                    type="button"
                    disabled={busy}
                    onClick={() => choose(l.locationName)}
                    className={`${styles.btn} ${styles.btnGhost}`}
                    style={{ justifyContent: "flex-start", textAlign: "left" }}
                  >
                    <strong>{l.title}</strong>
                    {l.address ? <span style={{ color: "var(--ink-soft)", marginLeft: 8 }}>{l.address}</span> : null}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {error && <p style={{ fontSize: 13.5, color: "var(--danger)", margin: "0 0 12px" }}>{error}</p>}

      <button type="button" disabled={busy} onClick={disconnect} className={`${styles.btn} ${styles.btnGhost}`}>
        Desconectar
      </button>
    </div>
  );
}
