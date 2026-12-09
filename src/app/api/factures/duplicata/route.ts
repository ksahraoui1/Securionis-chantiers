import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { journaliser } from "@/lib/audit";
import { exigerAdministrateur, UUID } from "@/lib/facturation/acces";
import { chargerDuplicataPapier } from "@/lib/facturation/donnees";
import { logoEntreprise } from "@/lib/facturation/emission";
import { normaliserPeriode } from "@/lib/facturation/format";
import { genererPdfFacture } from "@/lib/facturation/pdf";

export const maxDuration = 60;

const NUMERO = /^[\p{L}\p{N}][\p{L}\p{N} ._/-]{0,29}$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Duplicata d'un mois facturé sur papier : PDF reconstitué, marqué DUPLICATA,
 * avec le numéro de la facture papier. Lecture seule — rien n'est enregistré,
 * aucun numéro de la série n'est consommé, aucune visite n'est rattachée.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`factures-duplicata:${acces.user.id}`, 60, 3600_000))) {
    return NextResponse.json({ error: "Trop de demandes. Réessayez plus tard." }, { status: 429 });
  }
  const corps = await request.json().catch(() => null) as Record<string, unknown> | null;
  const clientId = typeof corps?.client_id === "string" && UUID.test(corps.client_id) ? corps.client_id : null;
  const periode = typeof corps?.periode === "string" ? normaliserPeriode(corps.periode) : null;
  const numero = typeof corps?.numero === "string" ? corps.numero.trim() : "";
  const dateBrute = typeof corps?.date_facture === "string" ? corps.date_facture.trim() : "";
  if (!clientId) return NextResponse.json({ error: "Client invalide." }, { status: 400 });
  if (!periode) return NextResponse.json({ error: "Mois invalide (format AAAA-MM)." }, { status: 400 });
  if (!NUMERO.test(numero)) return NextResponse.json({ error: "Numéro de la facture papier requis (30 caractères au plus, lettres, chiffres, espace, . _ / -)." }, { status: 400 });
  if (dateBrute && (!DATE.test(dateBrute) || Number.isNaN(Date.parse(dateBrute)))) {
    return NextResponse.json({ error: "Date de facture invalide." }, { status: 400 });
  }

  try {
    const resultat = await chargerDuplicataPapier(supabase, {
      entrepriseId: acces.entrepriseId, clientId, periode, numero, dateFacture: dateBrute || null,
    });
    if (!resultat.document) return NextResponse.json({ error: resultat.erreur }, { status: 422 });
    const pdf = await genererPdfFacture(resultat.document, await logoEntreprise(supabase, acces.entrepriseId));
    await journaliser({
      userId: acces.user.id, action: "duplicata_facture_papier", resource: "clients", resourceId: clientId,
      details: { periode, numero, montant: resultat.document.montant_total, positions: resultat.document.lignes.length },
    });
    const nom = `facture_${numero.replace(/[^\w-]+/g, "_")}_duplicata.pdf`;
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${nom}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[factures/duplicata]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Duplicata indisponible." }, { status: 500 });
  }
}
