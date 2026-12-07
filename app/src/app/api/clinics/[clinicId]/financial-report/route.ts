import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMonthlyReport, monthlyReportCsv, type ReportView } from "@/lib/financialReport";
import { resolveMonth } from "@/lib/mobileFinance";

/** CSV do relatório financeiro do mês (`?mes=AAAA-MM&ver=recebido|lancado`) — o mesmo que a tela mostra. */
export async function GET(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const sp = req.nextUrl.searchParams;
  const month = resolveMonth(sp.get("mes") ?? undefined);
  const view: ReportView = sp.get("ver") === "lancado" ? "lancado" : "recebido";

  const supabase = await createSupabaseServerClient();
  const report = await getMonthlyReport(supabase, auth.clinic.id, month, view, auth.clinic.room_rental_enabled);

  return new NextResponse(monthlyReportCsv(report), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="relatorio-financeiro-${view}-${month}.csv"`,
    },
  });
}
