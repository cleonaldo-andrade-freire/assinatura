import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAccessToken } from "@/lib/googleBusiness";
import type { Clinic, ClinicGoogleBusiness } from "@/lib/database.types";

/** Owner da clínica da URL, ou null. As rotas do Google Perfil da Empresa são só do owner. */
export async function requireOwner(clinicId: string): Promise<Clinic | null> {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== clinicId || auth.role !== "owner") return null;
  return auth.clinic;
}

export async function getConnection(clinicId: string): Promise<ClinicGoogleBusiness | null> {
  const supabase = createSupabaseAdminClient();
  const { data } = await supabase.from("clinic_google_business").select("*").eq("clinic_id", clinicId).maybeSingle();
  return (data as ClinicGoogleBusiness | null) ?? null;
}

/** Conexão com perfil escolhido + token de acesso novo. */
export async function getConnectedAccess(
  clinicId: string
): Promise<{ connection: ClinicGoogleBusiness & { account_name: string; location_name: string }; accessToken: string } | null> {
  const connection = await getConnection(clinicId);
  if (!connection?.account_name || !connection.location_name) return null;
  const accessToken = await getAccessToken(connection.refresh_token);
  return { connection: connection as ClinicGoogleBusiness & { account_name: string; location_name: string }, accessToken };
}
