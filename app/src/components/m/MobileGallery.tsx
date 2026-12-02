"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { compressImage } from "@/lib/imageCompress";
import { groupGalleryByDay, sortGallery, type GalleryItem, type GalleryOrder } from "@/lib/patientGallery";
import s from "./mobileApp.module.css";

const MAX_PER_UPLOAD = 10;

/**
 * Fotos do paciente no celular: linha do tempo (enviadas + dos atendimentos),
 * da mais antiga pra mais recente, e "foto avulsa" pela câmera ou galeria —
 * vai pra aba Imagens da ficha, sem ligar a nenhuma evolução.
 */
export function MobileGallery({ clinicId, patientId, items }: { clinicId: string; patientId: string; items: GalleryItem[] }) {
  const router = useRouter();
  const [order, setOrder] = useState<GalleryOrder>("asc");
  const [filter, setFilter] = useState<"all" | "upload" | "evolution">("all");
  const [viewer, setViewer] = useState<{ list: GalleryItem[]; index: number } | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const visible = useMemo(() => items.filter((i) => filter === "all" || i.kind === filter), [items, filter]);
  const ordered = useMemo(() => sortGallery(visible, order), [visible, order]);
  const groups = useMemo(() => groupGalleryByDay(ordered), [ordered]);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    const picked = Array.from(files).slice(0, MAX_PER_UPLOAD);
    try {
      setUploading(`Preparando ${picked.length} foto${picked.length === 1 ? "" : "s"}…`);
      const compressed = await Promise.all(picked.map((f) => compressImage(f)));
      // Uma por requisição: fica abaixo do limite de envio e uma falha não derruba as outras.
      let failed = 0;
      for (let i = 0; i < compressed.length; i++) {
        setUploading(`Enviando ${i + 1} de ${compressed.length}…`);
        const form = new FormData();
        form.append("images", compressed[i]);
        form.append("descriptions", description.trim());
        const res = await fetch(`/api/clinics/${clinicId}/patients/${patientId}/images`, { method: "POST", body: form }).catch(() => null);
        if (!res?.ok) failed++;
      }
      if (failed > 0) setError(`${failed} foto${failed === 1 ? "" : "s"} não ${failed === 1 ? "foi enviada" : "foram enviadas"}. Tente de novo.`);
      setDescription("");
      router.refresh();
    } finally {
      setUploading(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const counts = {
    all: items.length,
    upload: items.filter((i) => i.kind === "upload").length,
    evolution: items.filter((i) => i.kind === "evolution").length,
  };

  return (
    <>
      <div className={s.card}>
        <p style={{ fontWeight: 700, margin: "0 0 8px" }}>Nova foto</p>
        <input
          className={s.field}
          placeholder="Descrição (opcional) — ex.: antes do clareamento"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          style={{ marginBottom: 10 }}
        />
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
        <button type="button" className={s.primary} disabled={!!uploading} onClick={() => fileInput.current?.click()}>
          {uploading ?? "📷 Tirar foto ou escolher da galeria"}
        </button>
        {error && (
          <div className={s.error} style={{ marginTop: 10, marginBottom: 0 }}>
            {error}
          </div>
        )}
      </div>

      <div className={s.chips} style={{ marginBottom: 12 }}>
        {(
          [
            ["all", "Todas"],
            ["upload", "Avulsas"],
            ["evolution", "Atendimentos"],
          ] as const
        ).map(([value, label]) => (
          <button key={value} type="button" className={s.chip} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label} ({counts[value]})
          </button>
        ))}
        <button type="button" className={s.chip} onClick={() => setOrder((o) => (o === "asc" ? "desc" : "asc"))}>
          {order === "asc" ? "↓ Antigas primeiro" : "↑ Recentes primeiro"}
        </button>
      </div>

      {groups.length === 0 ? (
        <p className={s.empty}>Nenhuma foto ainda.</p>
      ) : (
        groups.map((g) => (
          <div key={g.label} className={s.section}>
            <p className={s.sectionLabel}>{g.label}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {g.items.map((it) => (
                <button
                  key={`${it.kind}-${it.id}`}
                  type="button"
                  onClick={() => setViewer({ list: ordered, index: ordered.indexOf(it) })}
                  style={{ position: "relative", padding: 0, border: 0, background: "transparent" }}
                  aria-label={it.evolutionLabel ?? it.description ?? it.fileName}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.url} alt="" loading="lazy" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10, display: "block" }} />
                  {it.kind === "evolution" && (
                    <span
                      style={{ position: "absolute", left: 4, bottom: 4, fontSize: 11, fontWeight: 700, background: "rgba(0,0,0,0.6)", color: "#fff", borderRadius: 6, padding: "1px 6px" }}
                    >
                      📋 atendimento
                    </span>
                  )}
                </button>
              ))}
            </div>
            {g.items.some((it) => it.evolutionLabel || it.description) && (
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12.5, color: "var(--ink-soft)" }}>
                {[...new Set(g.items.map((it) => it.evolutionLabel ?? it.description).filter(Boolean))].map((t) => (
                  <li key={t as string}>{t}</li>
                ))}
              </ul>
            )}
          </div>
        ))
      )}

      <ImageLightbox
        open={viewer !== null}
        onClose={() => setViewer(null)}
        images={(viewer?.list ?? []).map((it) => ({
          url: it.url,
          alt: it.evolutionLabel ? `${it.evolutionLabel}${it.description ? ` — ${it.description}` : ""}` : it.description || it.fileName,
        }))}
        index={viewer?.index ?? 0}
        onIndexChange={(next) => setViewer((v) => (v ? { ...v, index: next } : v))}
      />
    </>
  );
}
