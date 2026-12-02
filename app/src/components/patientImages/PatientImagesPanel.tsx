"use client";

import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ToastStack, useToasts } from "@/components/ui/Toast";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { UploadImagesModal } from "@/components/patientImages/UploadImagesModal";
import {
  groupGalleryByDay,
  sortGallery,
  uploadToGalleryItem,
  type GalleryItem,
  type GalleryOrder,
} from "@/lib/patientGallery";
import type { PatientImage } from "@/lib/database.types";
import styles from "@/styles/shell.module.css";
import pi from "./patientImages.module.css";

type Filter = "all" | "upload" | "evolution";

/**
 * Aba Imagens da ficha do paciente: imagens enviadas aqui + fotos tiradas
 * nos atendimentos (evoluções), numa linha do tempo só. Fotos de evolução
 * ficam só pra ver — editar/apagar continua pela própria evolução.
 */
export function PatientImagesPanel({ clinicId, patientId }: { clinicId: string; patientId: string }) {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [order, setOrder] = useState<GalleryOrder>("asc");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ groupLabel: string; index: number } | null>(null);
  const [editingDescriptionId, setEditingDescriptionId] = useState<string | null>(null);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [savingDescriptionId, setSavingDescriptionId] = useState<string | null>(null);
  const { toasts, push, dismiss } = useToasts();

  useEffect(() => {
    fetch(`/api/clinics/${clinicId}/patients/${patientId}/gallery`)
      .then((res) => res.json())
      .then((data) => setItems(data.items ?? []))
      .catch(() => push("Falha ao carregar as imagens."))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicId, patientId]);

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/patients/${patientId}/images/${id}`, { method: "DELETE" });
      if (!res.ok) {
        push("Falha ao excluir. Tenta de novo.");
        return;
      }
      setItems((prev) => prev.filter((it) => !(it.kind === "upload" && it.id === id)));
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  function startEditDescription(it: GalleryItem) {
    setEditingDescriptionId(it.id);
    setDescriptionDraft(it.description ?? "");
  }

  async function handleSaveDescription(id: string) {
    setSavingDescriptionId(id);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/patients/${patientId}/images/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: descriptionDraft }),
      });
      const data = await res.json();
      if (!res.ok) {
        push("Falha ao salvar a descrição. Tenta de novo.");
        return;
      }
      const updated = uploadToGalleryItem(clinicId, patientId, data.image as PatientImage);
      setItems((prev) => prev.map((it) => (it.kind === "upload" && it.id === id ? updated : it)));
      setEditingDescriptionId(null);
    } finally {
      setSavingDescriptionId(null);
    }
  }

  const counts = useMemo(
    () => ({
      all: items.length,
      upload: items.filter((i) => i.kind === "upload").length,
      evolution: items.filter((i) => i.kind === "evolution").length,
    }),
    [items]
  );

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const visible = items.filter(
      (it) =>
        (filter === "all" || it.kind === filter) &&
        (!q ||
          it.fileName.toLowerCase().includes(q) ||
          (it.description?.toLowerCase().includes(q) ?? false) ||
          (it.evolutionLabel?.toLowerCase().includes(q) ?? false))
    );
    return groupGalleryByDay(sortGallery(visible, order));
  }, [items, search, filter, order]);

  const filterBtn = (value: Filter, label: string) => (
    <button
      type="button"
      onClick={() => setFilter(value)}
      className={`${styles.btn} ${filter === value ? styles.btnPrimary : styles.btnGhost}`}
      style={{ fontSize: 12.5, padding: "5px 10px" }}
    >
      {label} ({counts[value]})
    </button>
  );

  return (
    <div>
      <div className={pi.toolbar} style={{ flexWrap: "wrap", gap: 8 }}>
        <div className={styles.searchBox} style={{ maxWidth: 260 }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.7" />
            <path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, descrição ou procedimento…" className={styles.searchInput} />
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {filterBtn("all", "Todas")}
          {filterBtn("upload", "Enviadas")}
          {filterBtn("evolution", "De atendimentos")}
          <button
            type="button"
            onClick={() => setOrder((o) => (o === "asc" ? "desc" : "asc"))}
            className={`${styles.btn} ${styles.btnGhost}`}
            style={{ fontSize: 12.5, padding: "5px 10px" }}
            title="Inverter a ordem"
          >
            {order === "asc" ? "↓ Mais antigas primeiro" : "↑ Mais recentes primeiro"}
          </button>
        </div>
        <button type="button" onClick={() => setUploadOpen(true)} className={`${styles.btn} ${styles.btnPrimary}`}>
          + Novo
        </button>
      </div>

      {loading ? (
        <p style={{ color: "var(--ink-soft)", fontSize: 13.5 }}>Carregando…</p>
      ) : groups.length === 0 ? (
        <div className={styles.emptyState}>
          {search ? `Nenhuma imagem encontrada pra "${search}".` : filter === "evolution" ? "Nenhuma foto de atendimento ainda." : "Nenhuma imagem ainda."}
        </div>
      ) : (
        groups.map((group) => (
          <div key={group.label} className={pi.dateGroup}>
            <p className={pi.dateLabel}>{group.label}</p>
            <div className={pi.grid}>
              {group.items.map((it, itIndex) => {
                const isEditingDescription = editingDescriptionId === it.id;
                const fromEvolution = it.kind === "evolution";
                return (
                  <div key={`${it.kind}-${it.id}`} className={pi.tile}>
                    <div
                      className={pi.thumbFrame}
                      onClick={() => setLightbox({ groupLabel: group.label, index: itIndex })}
                      style={{ cursor: "pointer" }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={it.url} alt={it.fileName} />
                      <div className={pi.thumbOverlay}>
                        <a
                          href={it.url}
                          download={it.fileName}
                          className={pi.thumbAction}
                          aria-label="Baixar"
                          title="Baixar"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M12 4v11M12 15l-4-4M12 15l4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M5 19h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                          </svg>
                        </a>
                        {!fromEvolution && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(it.id);
                            }}
                            className={`${pi.thumbAction} ${pi.thumbActionDanger}`}
                            aria-label="Excluir"
                            title="Excluir"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path
                                d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-8 0v12a1 1 0 001 1h6a1 1 0 001-1V7"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </button>
                        )}
                      </div>
                    </div>
                    {fromEvolution ? (
                      <>
                        <p
                          className={pi.fileName}
                          title={`${it.evolutionLabel} — foto do atendimento (edite pela evolução)`}
                          style={{ color: "var(--brand)", fontWeight: 600 }}
                        >
                          📋 {it.evolutionLabel}
                        </p>
                        {it.description && (
                          <p className={pi.description} title={it.description} style={{ cursor: "default" }}>
                            {it.description}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <p className={pi.fileName} title={it.fileName}>
                          {it.fileName}
                        </p>
                        {isEditingDescription ? (
                          <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
                            <input
                              type="text"
                              autoFocus
                              className={styles.input}
                              style={{ fontSize: 11.5, padding: "4px 6px" }}
                              value={descriptionDraft}
                              onChange={(e) => setDescriptionDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveDescription(it.id);
                                if (e.key === "Escape") setEditingDescriptionId(null);
                              }}
                              onBlur={() => handleSaveDescription(it.id)}
                              disabled={savingDescriptionId === it.id}
                              placeholder="Descrição…"
                            />
                          </div>
                        ) : (
                          <p className={pi.description} title={it.description ?? "Adicionar descrição"} onClick={() => startEditDescription(it)}>
                            {it.description || "+ Adicionar descrição"}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      <UploadImagesModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        clinicId={clinicId}
        patientId={patientId}
        onUploaded={(newImages) => setItems((prev) => [...prev, ...newImages.map((img) => uploadToGalleryItem(clinicId, patientId, img))])}
      />

      <ImageLightbox
        open={lightbox !== null}
        onClose={() => setLightbox(null)}
        images={(groups.find((g) => g.label === lightbox?.groupLabel)?.items ?? []).map((it) => ({
          url: it.url,
          alt: it.evolutionLabel ? `${it.evolutionLabel}${it.description ? ` — ${it.description}` : ""}` : it.description || it.fileName,
        }))}
        index={lightbox?.index ?? 0}
        onIndexChange={(next) => setLightbox((prev) => (prev ? { ...prev, index: next } : prev))}
      />

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Excluir imagem"
        message="Isso remove a imagem da ficha do paciente. Não é possível desfazer."
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        danger
        loading={deletingId !== null}
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
        onCancel={() => setConfirmDeleteId(null)}
      />
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
