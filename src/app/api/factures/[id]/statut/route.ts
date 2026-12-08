import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exigerAdministrateur, reponseErreurSql, UUID } from "@/lib/facturation/acces";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Suivi d'une facture émise : payée (date), non payée, annulée (motif). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  const corps = await request.json().catch(() => null) as { action?: unknown; date?: unknown; motif?: unknown } | null;
  let resultat;
  if (corps?.action === "payee" && typeof corps.date === "string" && DATE.test(corps.date)) {
    resultat = await supabase.rpc("marquer_facture_payee", { p_facture: id, p_date: corps.date });
  } else if (corps?.action === "impayee") {
    resultat = await supabase.rpc("marquer_facture_payee", { p_facture: id, p_date: null });
  } else if (corps?.action === "annuler" && typeof corps.motif === "string" && corps.motif.trim().length >= 3 && corps.motif.length <= 500) {
    resultat = await supabase.rpc("annuler_facture", { p_facture: id, p_motif: corps.motif });
  } else {
    return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  }
  if (resultat.error) return reponseErreurSql(resultat.error);
  return NextResponse.json({ ok: true });
}
