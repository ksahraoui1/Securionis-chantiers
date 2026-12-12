import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { requireApiUser } from "@/lib/supabase/require-api-user";

export type AccesFacturation =
  | { user: User; entrepriseId: string; response: null }
  | { user: null; entrepriseId: null; response: NextResponse };

/**
 * Session MFA d'un administrateur dont l'entreprise dispose de la facturation. La base revérifie
 * tout (RLS et procédures) : ce contrôle donne surtout un refus lisible.
 */
export async function exigerAdministrateur(sb: SupabaseClient): Promise<AccesFacturation> {
  const session = await requireApiUser(sb);
  if (!session.user) return { user: null, entrepriseId: null, response: session.response };
  const { data: profil } = await sb.from("profiles").select("role, entreprise_id").eq("id", session.user.id).maybeSingle();
  if (profil?.role !== "administrateur" || !profil.entreprise_id) {
    return { user: null, entrepriseId: null, response: NextResponse.json({ error: "Réservé à l'administrateur." }, { status: 403 }) };
  }
  const { data: autorisee } = await sb.rpc("facturation_autorisee");
  if (autorisee !== true) {
    return { user: null, entrepriseId: null, response: NextResponse.json({ error: "La facturation n'est pas disponible pour votre entreprise." }, { status: 403 }) };
  }
  return { user: session.user, entrepriseId: profil.entreprise_id as string, response: null };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Message d'erreur SQL → réponse HTTP, sans détail technique superflu. */
export function reponseErreurSql(error: { code?: string; message: string }): NextResponse {
  const statut = error.code === "40001" ? 409 : error.code === "42501" ? 403 : error.code === "23505" ? 409 : 400;
  const message = error.code === "23505" ? "Une prestation de ce brouillon est déjà facturée ailleurs." : error.message;
  return NextResponse.json({ error: message, code: error.code }, { status: statut });
}
