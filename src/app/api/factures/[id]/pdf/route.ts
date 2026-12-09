import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerAdministrateur, UUID } from "@/lib/facturation/acces";
import { chargerFacture, chargerParametres, documentDuplicata } from "@/lib/facturation/donnees";
import { assurerPdfEmis, logoEntreprise, rendrePdf } from "@/lib/facturation/emission";
import { genererPdfFacture } from "@/lib/facturation/pdf";
import { journaliser } from "@/lib/audit";

export const maxDuration = 60;

/**
 * Aperçu d'un brouillon, ou PDF figé (vérifié par empreinte) d'une facture émise.
 * `?duplicata=1` : copie marquée DUPLICATA d'une facture émise ou payée, rendue
 * depuis son snapshot, jamais archivée — l'original reste l'unique PDF figé.
 */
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
    const duplicata = request.nextUrl.searchParams.get("duplicata") === "1";
    if (duplicata && (facture.statut === "brouillon" || facture.statut === "annulee" || !facture.numero || !facture.snapshot)) {
      return NextResponse.json({ error: "Duplicata possible seulement pour une facture émise ou payée." }, { status: 409 });
    }
    let pdf: Buffer;
    if (duplicata) {
      pdf = await genererPdfFacture(documentDuplicata(facture), await logoEntreprise(supabase, facture.entreprise_id));
      await journaliser({
        userId: acces.user.id, action: "duplicata_facture", resource: "factures", resourceId: facture.id,
        details: { numero: facture.numero, statut: facture.statut },
      });
    } else {
      pdf = facture.statut === "brouillon"
        ? await rendrePdf(supabase, facture, await chargerParametres(supabase, acces.entrepriseId))
        : await assurerPdfEmis(supabase, facture);
    }
    const nom = facture.numero
      ? `facture_${facture.numero}${duplicata ? "_duplicata" : ""}.pdf`
      : `brouillon_${facture.client.nom.replace(/[^\w-]+/g, "_")}.pdf`;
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
