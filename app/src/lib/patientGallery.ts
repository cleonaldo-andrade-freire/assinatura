import type { SupabaseClient } from "@supabase/supabase-js";
import type { PatientImage } from "@/lib/database.types";

/**
 * Galeria do paciente = imagens enviadas na aba Imagens (patient_images) +
 * fotos tiradas nos atendimentos (treatment_evolutions.image_keys). As fotos
 * de evolução NÃO são copiadas: são lidas de onde já estão, e na galeria
 * ficam só pra ver (fazem parte do registro clínico, que pode estar assinado).
 */
export interface GalleryItem {
  kind: "upload" | "evolution";
  /** id da imagem (upload) ou "<evolutionId>/<fileKey>" (evolução). */
  id: string;
  url: string;
  /** Momento usado pra ordenar/agrupar: data do envio, ou data do atendimento. */
  at: string;
  fileName: string;
  description: string | null;
  evolutionId: string | null;
  /** "Evolução de 02/12/2026 — Restauração em resina 36" */
  evolutionLabel: string | null;
}

export type GalleryOrder = "asc" | "desc";

export function sortGallery(items: GalleryItem[], order: GalleryOrder): GalleryItem[] {
  return [...items].sort((a, b) => {
    const diff = new Date(a.at).getTime() - new Date(b.at).getTime();
    return order === "asc" ? diff : -diff;
  });
}

/** Agrupa por dia (calendário do Brasil), mantendo a ordem recebida. */
export function groupGalleryByDay(items: GalleryItem[]): { label: string; items: GalleryItem[] }[] {
  const groups = new Map<string, GalleryItem[]>();
  for (const it of items) {
    const label = new Date(it.at).toLocaleDateString("pt-BR", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "America/Sao_Paulo",
    });
    const list = groups.get(label) ?? [];
    list.push(it);
    groups.set(label, list);
  }
  return Array.from(groups.entries()).map(([label, list]) => ({ label, items: list }));
}

export function uploadToGalleryItem(clinicId: string, patientId: string, img: PatientImage): GalleryItem {
  return {
    kind: "upload",
    id: img.id,
    url: `/api/clinics/${clinicId}/patients/${patientId}/images/${img.id}`,
    at: img.created_at,
    fileName: img.file_name,
    description: img.description,
    evolutionId: null,
    evolutionLabel: null,
  };
}

function brDate(dateStr: string): string {
  return dateStr.split("-").reverse().join("/");
}

export async function loadPatientGallery(supabase: SupabaseClient, clinicId: string, patientId: string): Promise<GalleryItem[]> {
  const [uploadsRes, evolutionsRes] = await Promise.all([
    supabase.from("patient_images").select("*").eq("clinic_id", clinicId).eq("patient_id", patientId),
    supabase
      .from("treatment_evolutions")
      .select("id, treatment_id, evolution_date, created_at, image_keys, image_names, image_descriptions")
      .eq("clinic_id", clinicId)
      .eq("patient_id", patientId),
  ]);

  const uploads = ((uploadsRes.data as PatientImage[]) ?? []).map((img) => uploadToGalleryItem(clinicId, patientId, img));

  const evolutions = ((evolutionsRes.data ?? []) as {
    id: string;
    treatment_id: string | null;
    evolution_date: string;
    created_at: string;
    image_keys: string[] | null;
    image_names: string[] | null;
    image_descriptions: string[] | null;
  }[]).filter((e) => (e.image_keys?.length ?? 0) > 0);

  // Nome do(s) procedimento(s) de cada evolução, pra etiqueta.
  const treatmentNamesByEvolution = new Map<string, string[]>();
  if (evolutions.length > 0) {
    const { data: links } = await supabase
      .from("treatment_evolution_treatments")
      .select("treatment_evolution_id, treatment_id")
      .in(
        "treatment_evolution_id",
        evolutions.map((e) => e.id)
      );
    const linkRows = (links ?? []) as { treatment_evolution_id: string; treatment_id: string }[];
    const treatmentIds = [...new Set([...linkRows.map((l) => l.treatment_id), ...evolutions.flatMap((e) => (e.treatment_id ? [e.treatment_id] : []))])];
    const { data: treatments } = treatmentIds.length
      ? await supabase.from("treatments").select("id, treatment_name, tooth_region").in("id", treatmentIds)
      : { data: [] };
    const nameById = new Map(
      ((treatments ?? []) as { id: string; treatment_name: string; tooth_region: string | null }[]).map((t) => [
        t.id,
        `${t.treatment_name}${t.tooth_region ? ` ${t.tooth_region}` : ""}`,
      ])
    );
    for (const e of evolutions) {
      const ids = linkRows.filter((l) => l.treatment_evolution_id === e.id).map((l) => l.treatment_id);
      if (ids.length === 0 && e.treatment_id) ids.push(e.treatment_id);
      treatmentNamesByEvolution.set(e.id, ids.flatMap((id) => (nameById.has(id) ? [nameById.get(id)!] : [])));
    }
  }

  const fromEvolutions: GalleryItem[] = evolutions.flatMap((e) => {
    const names = treatmentNamesByEvolution.get(e.id) ?? [];
    const label = `Evolução de ${brDate(e.evolution_date)}${names.length ? ` — ${names.join(", ")}` : ""}`;
    // Data do atendimento ao meio-dia de Brasília (não cai no dia errado por fuso).
    const at = new Date(`${e.evolution_date}T12:00:00-03:00`).toISOString();
    return (e.image_keys ?? []).map((key, i) => {
      const fileKey = key.split("/").pop() ?? key;
      return {
        kind: "evolution" as const,
        id: `${e.id}/${fileKey}`,
        url: `/api/clinics/${clinicId}/treatment-evolutions/${e.id}/images/${fileKey}`,
        at,
        fileName: e.image_names?.[i] || "foto do atendimento",
        description: e.image_descriptions?.[i] || null,
        evolutionId: e.id,
        evolutionLabel: label,
      };
    });
  });

  return [...uploads, ...fromEvolutions];
}
