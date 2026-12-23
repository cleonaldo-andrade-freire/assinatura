import { NextRequest, NextResponse } from "next/server";
import { getCurrentClinic } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import type { Lead, LeadMessage } from "@/lib/database.types";
import { LEAD_CONVERSION_LABEL, conversionMonthLabel, type LeadConversion } from "@/lib/leadConversion";
import { loadLeadConversions, parseConversionFilter } from "@/lib/leadConversionData";

const EXPORT_ROW_LIMIT = 2000;

const SENDER: Record<LeadMessage["role"], string> = {
  patient: "Paciente",
  bot: "Assistente",
  staff: "Recepção",
};

function csvField(value: string): string {
  if (/[;"\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function brDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function brShort(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Com `?conv=AAAA-MM` (ou `?conv=todas`): só os leads que CONVERTERAM naquele
 * mês — mês do primeiro agendamento, mesma régua do filtro da tela — com as
 * colunas da conversão. Sem `conv`, o export completo abaixo.
 *
 * Exporta os leads (todos os status, incluindo arquivados) criados a partir de
 * `?desde=AAAA-MM-DD` — uma linha por lead, com a conversa inteira numa célula.
 * Pro gestor de tráfego cruzar volume/conversão com as campanhas. CSV com
 * separador `;` e BOM, como o export de despesas.
 */
export async function GET(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const clinic = await getCurrentClinic();
  if (!clinic || clinic.id !== params.clinicId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const desdeParam = req.nextUrl.searchParams.get("desde") ?? "";
  const defaultDesde = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(desdeParam) ? desdeParam : defaultDesde;
  const desdeISO = new Date(`${desde}T00:00:00-03:00`).toISOString();

  const supabase = await createSupabaseServerClient();
  const conv = parseConversionFilter(req.nextUrl.searchParams.get("conv"));

  let leads: Lead[] = [];
  let conversions = new Map<string, LeadConversion>();
  if (conv) {
    conversions = (await loadLeadConversions(supabase, clinic.id)).conversions;
    const ids = [...conversions.entries()]
      .filter(([, c]) => conv === "todas" || c.month === conv)
      .map(([id]) => id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase
        .from("leads")
        .select("*")
        .eq("clinic_id", clinic.id)
        .in("id", ids.slice(i, i + 200));
      leads.push(...((data as Lead[]) ?? []));
    }
    // Ordem do relatório: pela data do primeiro agendamento.
    leads.sort((a, b) => conversions.get(a.id)!.appointmentAt.localeCompare(conversions.get(b.id)!.appointmentAt));
  } else {
    const { data: leadsData } = await supabase
      .from("leads")
      .select("*")
      .eq("clinic_id", clinic.id)
      .gte("created_at", desdeISO)
      .order("created_at", { ascending: false })
      .limit(EXPORT_ROW_LIMIT);
    leads = (leadsData as Lead[]) ?? [];
  }

  const byLead = new Map<string, LeadMessage[]>();
  if (leads.length > 0) {
    const { data: msgData } = await supabase
      .from("lead_messages")
      .select("lead_id, role, content, created_at")
      .in(
        "lead_id",
        leads.map((l) => l.id)
      )
      .order("created_at", { ascending: true });
    for (const m of (msgData as Pick<LeadMessage, "lead_id" | "role" | "content" | "created_at">[]) ?? []) {
      const arr = byLead.get(m.lead_id) ?? [];
      arr.push(m as LeadMessage);
      byLead.set(m.lead_id, arr);
    }
  }

  const convHeader = conv ? ["Mês da conversão", "1º agendamento", "Situação da conversão"] : [];
  const header = [
    ...convHeader,
    "Criado em",
    "Nome",
    "Telefone",
    "Status",
    "Origem",
    "Arquivado",
    "Motivo",
    "Nº de mensagens",
    "1ª mensagem do paciente",
    "Última atividade",
    "Conversa",
  ];
  const lines = [header.map(csvField).join(";")];

  for (const lead of leads) {
    const msgs = byLead.get(lead.id) ?? [];
    const firstPatient = msgs.find((m) => m.role === "patient")?.content ?? "";
    const conversa = msgs.map((m) => `[${brShort(m.created_at)}] ${SENDER[m.role]}: ${m.content}`).join("\n");
    const c = conversions.get(lead.id);
    const convCols = conv && c ? [conversionMonthLabel(c.month), brDateTime(c.appointmentAt), LEAD_CONVERSION_LABEL[c.kind]] : [];
    lines.push(
      [
        ...convCols,
        brDateTime(lead.created_at),
        lead.patient_name ?? "",
        lead.patient_phone,
        LEAD_STATUS_LABEL[lead.status],
        lead.source === "indicacao" ? "Indicação" : "Tráfego pago",
        lead.archived_at ? "Sim" : "Não",
        lead.clinical_summary ?? "",
        String(msgs.length),
        firstPatient,
        brDateTime(lead.last_message_at ?? lead.created_at),
        conversa,
      ]
        .map((v) => csvField(String(v)))
        .join(";")
    );
  }

  const csv = "﻿" + lines.join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${conv ? `leads-convertidos-${conv}` : `leads-desde-${desde}`}.csv"`,
    },
  });
}
