import { notFound } from "next/navigation";
import Script from "next/script";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidToken } from "@/lib/validation";
import { clinicLinkPreview } from "@/lib/linkPreview";

// Link de WhatsApp: nada de HTML em cache (o link do Google pode mudar).
export const dynamic = "force-dynamic";

/** Cartão de prévia com a logo da clínica — é o que deixa o link clicável no iPhone. */
export function generateMetadata({ params }: { params: { token: string } }) {
  return clinicLinkPreview("avaliar", params.token);
}

/**
 * Página curta do pedido de avaliação: segue sozinha para o Google (por
 * JavaScript, que o robô da prévia não roda — assim só conta clique de gente)
 * e mostra um botão, caso o redirecionamento não aconteça.
 */
export default async function AvaliarPage({ params }: { params: { token: string } }) {
  if (!isValidToken(params.token)) notFound();

  const supabase = createSupabaseAdminClient();
  const { data: request } = await supabase
    .from("review_requests")
    .select("clinic_id, patient_name")
    .eq("token", params.token)
    .maybeSingle();
  if (!request) notFound();

  const { data: clinic } = await supabase
    .from("clinics")
    .select("name, logo_url, google_review_url")
    .eq("id", request.clinic_id)
    .single();
  if (!clinic?.google_review_url) notFound();

  const goHref = `/api/avaliar/${params.token}`;

  return (
    <div className="wrap">
      <header style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
        {clinic.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={clinic.logo_url} alt="" style={{ width: 32, height: 32, objectFit: "contain", borderRadius: 6 }} />
        )}
        <span style={{ fontFamily: "Georgia, serif", fontWeight: 600, fontSize: 17, color: "var(--brand-deep)" }}>{clinic.name}</span>
      </header>

      <div className="card" style={{ textAlign: "center" }}>
        <p style={{ fontSize: 34, margin: "0 0 6px", letterSpacing: 4, color: "#f5b301" }} aria-hidden="true">
          ★★★★★
        </p>
        <h1>Conte como foi seu atendimento</h1>
        <p style={{ color: "var(--ink-soft)", fontSize: 15 }}>
          Sua avaliação no Google ajuda outras pessoas a conhecerem a {clinic.name}. Leva menos de um minuto.
        </p>
        <a href={goHref} className="btn-primary" style={{ display: "inline-block", marginTop: 12, textDecoration: "none" }}>
          Avaliar no Google
        </a>
        <p style={{ color: "var(--ink-soft)", fontSize: 12.5, marginTop: 14 }}>Abrindo o Google…</p>
      </div>

      <Script id="go-review" strategy="afterInteractive">{`setTimeout(function(){location.replace(${JSON.stringify(goHref)})},600);`}</Script>
    </div>
  );
}
