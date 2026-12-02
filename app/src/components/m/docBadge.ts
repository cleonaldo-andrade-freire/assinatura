import type { DocumentStatus } from "@/lib/documentStatus";
import s from "./mobileApp.module.css";

/** Cor do selo de status do documento no app do celular. */
export const DOC_BADGE: Record<DocumentStatus, string> = {
  assinado: s.badgeOk,
  pendente_assinatura: s.badgeWarn,
  aguardando_assinatura: s.badgeInfo,
  falha: s.badgeDanger,
  rascunho: s.badgeInfo,
};
