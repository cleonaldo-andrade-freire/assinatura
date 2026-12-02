/**
 * Endereço e nome do PDF de um documento. Arquivo comum (sem "use client") de
 * propósito: as páginas do servidor chamam estas funções, e função exportada
 * de módulo "use client" não pode ser chamada no servidor (derrubava a página
 * de detalhe com "Application error").
 */
export function pdfFileName(kind: "certificate" | "prescription", patientName: string, id: string): string {
  const slug = patientName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${kind === "certificate" ? "atestado" : "receituario"}-${slug}-${id.slice(0, 8)}.pdf`;
}

export function pdfDownloadUrl(kind: "certificate" | "prescription", id: string): string {
  return kind === "certificate" ? `/api/certificates/download/${id}` : `/api/prescriptions/download/${id}`;
}
