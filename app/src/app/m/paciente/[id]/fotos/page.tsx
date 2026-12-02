import { notFound, redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadPatientGallery } from "@/lib/patientGallery";
import { PatientAvatar } from "@/components/PatientAvatar";
import { MobileGallery } from "@/components/m/MobileGallery";
import s from "@/components/m/mobileApp.module.css";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fotos do paciente no celular (aberto pela agenda): linha do tempo + foto avulsa. */
export default async function MobilePatientPhotos({ params }: { params: { id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;
  if (!UUID.test(params.id)) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: patient } = await supabase
    .from("patients")
    .select("id, name")
    .eq("id", params.id)
    .eq("clinic_id", clinic.id)
    .maybeSingle();
  if (!patient) notFound();

  const items = await loadPatientGallery(supabase, clinic.id, patient.id);

  return (
    <main className={s.page}>
      <a href="/m/agenda" className={s.linkBtn} style={{ display: "inline-block", textDecoration: "none" }}>
        ‹ Agenda
      </a>
      <div className={s.patientChip}>
        <PatientAvatar clinicId={clinic.id} patientId={patient.id} name={patient.name} size={52} tone="brand" />
        <span className={s.patientChipName}>
          {patient.name}
          <span className={s.rowSub} style={{ fontWeight: 400 }}>
            {items.length} foto{items.length === 1 ? "" : "s"}
          </span>
        </span>
      </div>
      <MobileGallery clinicId={clinic.id} patientId={patient.id} items={items} />
    </main>
  );
}
