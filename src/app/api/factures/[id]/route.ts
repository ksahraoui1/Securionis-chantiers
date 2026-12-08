import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerAdministrateur, reponseErreurSql, UUID } from "@/lib/facturation/acces";
import { sourcePourRpc } from "@/lib/facturation/donnees";
import type { LigneBrouillon, SourceBrouillon } from "@/lib/facturation/types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function ligneValide(l: unknown): l is LigneBrouillon {
  if (!l || typeof l !== "object") return false;
  const v = l as Record<string, unknown>;
  return typeof v.description === "string" && v.description.trim().length > 0 && v.description.length <= 1000
    && typeof v.ligne_dates === "string" && v.ligne_dates.length <= 300
    && typeof v.unite === "string" && v.unite.length >= 1 && v.unite.length <= 20
    && typeof v.quantite === "number" && Number.isFinite(v.quantite) && v.quantite >= 0 && v.quantite < 1e7
    && typeof v.prix_unitaire === "number" && Number.isFinite(v.prix_unitaire) && v.prix_unitaire >= 0 && v.prix_unitaire < 1e7;
}

/** Revue d'un brouillon : remplace positions et rattachements (sous révision). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`factures-revue:${acces.user.id}`, 300, 3600_000))) {
    return NextResponse.json({ error: "Trop de modifications. Réessayez plus tard." }, { status: 429 });
  }
  const corps = await request.json().catch(() => null) as {
    revision?: unknown; date_facture?: unknown; lignes?: unknown; sources?: unknown;
  } | null;
  if (!corps || !Number.isInteger(corps.revision) || !Array.isArray(corps.lignes) || !Array.isArray(corps.sources)
      || corps.lignes.length === 0 || corps.lignes.length > 500 || !corps.lignes.every(ligneValide)
      || (corps.date_facture != null && (typeof corps.date_facture !== "string" || !DATE.test(corps.date_facture)))) {
    return NextResponse.json({ error: "Brouillon invalide." }, { status: 400 });
  }
  const lignes = (corps.lignes as LigneBrouillon[]).map((l) => ({
    chantier_id: typeof l.chantier_id === "string" && UUID.test(l.chantier_id) ? l.chantier_id : null,
    ligne_dates: l.ligne_dates, description: l.description.trim(), quantite: l.quantite, unite: l.unite,
    prix_unitaire: l.prix_unitaire, manuelle: l.manuelle === true,
  }));
  const sources = (corps.sources as SourceBrouillon[]).map(sourcePourRpc);
  const { data, error } = await supabase.rpc("remplacer_brouillon_facture", {
    p_facture: id, p_revision: corps.revision, p_date_facture: corps.date_facture ?? null, p_lignes: lignes, p_sources: sources,
  });
  if (error) return reponseErreurSql(error);
  return NextResponse.json(data);
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  const revision = Number(request.nextUrl.searchParams.get("revision") ?? "x");
  if (!UUID.test(id) || !Number.isInteger(revision)) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const { error } = await supabase.rpc("supprimer_brouillon_facture", { p_facture: id, p_revision: revision });
  if (error) return reponseErreurSql(error);
  return NextResponse.json({ supprimee: true });
}
