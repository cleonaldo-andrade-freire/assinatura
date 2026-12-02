import { describe, expect, it } from "vitest";
import { groupGalleryByDay, sortGallery, type GalleryItem } from "./patientGallery";

function item(id: string, at: string, kind: GalleryItem["kind"] = "upload"): GalleryItem {
  return { kind, id, url: `/x/${id}`, at, fileName: id, description: null, evolutionId: null, evolutionLabel: null };
}

describe("galeria do paciente", () => {
  const items = [
    item("b", "2026-12-02T15:00:00Z"),
    item("evo", new Date("2026-11-10T12:00:00-03:00").toISOString(), "evolution"),
    item("a", "2026-11-09T13:00:00Z"),
  ];

  it("ordena da mais antiga pra mais recente (e o inverso)", () => {
    expect(sortGallery(items, "asc").map((i) => i.id)).toEqual(["a", "evo", "b"]);
    expect(sortGallery(items, "desc").map((i) => i.id)).toEqual(["b", "evo", "a"]);
  });

  it("agrupa por dia no fuso de Brasília, na ordem recebida", () => {
    const groups = groupGalleryByDay(sortGallery(items, "asc"));
    expect(groups.map((g) => g.label)).toEqual(["9 de novembro de 2026", "10 de novembro de 2026", "2 de dezembro de 2026"]);
  });

  it("foto de 23h em Brasília fica no dia certo (não pula pro dia seguinte em UTC)", () => {
    const late = item("late", "2026-12-03T02:30:00Z"); // 02/12 23:30 em Brasília
    expect(groupGalleryByDay([late])[0].label).toBe("2 de dezembro de 2026");
  });
});
