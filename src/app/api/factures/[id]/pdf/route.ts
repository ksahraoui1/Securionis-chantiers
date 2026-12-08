import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerAdministrateur, UUID } from "@/lib/facturation/acces";
import { chargerFacture, chargerParametres } from "@/lib/facturation/donnees";
import { assurerPdfEmis, rendrePdf } from "@/lib/facturation/emission";

export const maxDuration = 60;

/** Aperçu d'un brouillon, ou PDF figé (vérifié par empreinte) d'une facture émise. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`factures-pdf:${acces.user.id}`, 200, 3600_000))) {
    return NextResponse.json({ error: "Trop de demandes. Réessayez plus tard." }, { status: 429 });
  }
  try {
    const facture = await chargerFacture(supabase, id);
    if (!facture) return NextResponse.json({ error: "Facture introuvable." }, { status: 404 });
    const pdf = facture.statut === "brouillon"
      ? await rendrePdf(supabase, facture, await chargerParametres(supabase, acces.entrepriseId))
      : await assurerPdfEmis(supabase, facture);
    const nom = facture.numero ? `facture_${facture.numero}.pdf` : `brouillon_${facture.client.nom.replace(/[^\w-]+/g, "_")}.pdf`;
    const telecharger = request.nextUrl.searchParams.get("telecharger") === "1";
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${telecharger ? "attachment" : "inline"}; filename="${nom}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[factures/pdf]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "PDF indisponible." }, { status: 500 });
  }
}
