import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/supabase/require-api-user";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { journaliser } from "@/lib/audit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Cent ans : GoTrue ne connaît pas de bannissement sans durée. */
const BANNISSEMENT = "876000h";

/**
 * Désactive ou réactive un compte de sa propre entreprise.
 *
 * Remplace la suppression : visites, constats et journal portent le nom de
 * l'utilisateur. La colonne `desactive_le` fait autorité (migration 071) et
 * ferme l'accès immédiatement ; le bannissement Auth empêche en plus de se
 * reconnecter.
 */
export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { user, response } = await requireApiUser(supabase);
  if (response) return response;

  const { data: profile } = await supabase
    .from("profiles").select("role, entreprise_id").eq("id", user.id).single();
  if (profile?.role !== "administrateur" || !profile.entreprise_id) {
    return NextResponse.json({ error: "Accès non autorisé" }, { status: 403 });
  }

  const corps = await request.json().catch(() => null) as { userId?: unknown; actif?: unknown } | null;
  const userId = corps?.userId;
  const actif = corps?.actif;
  if (typeof userId !== "string" || !UUID.test(userId) || typeof actif !== "boolean") {
    return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  }
  if (userId === user.id) {
    return NextResponse.json({ error: "Vous ne pouvez pas désactiver votre propre compte" }, { status: 400 });
  }
  if (!(await checkRateLimit(`admin-activation:${user.id}`, 30, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Trop de requêtes. Réessayez plus tard." }, { status: 429 });
  }

  const service = await createServiceClient();
  const { data: cible } = await service
    .from("profiles").select("nom, entreprise_id").eq("id", userId).maybeSingle();
  if (!cible || cible.entreprise_id !== profile.entreprise_id) {
    return NextResponse.json({ error: "Utilisateur introuvable" }, { status: 404 });
  }

  // À la réactivation, la connexion est rouverte d'abord : un échec laisse le
  // compte fermé. À la désactivation, la base ferme d'abord.
  if (actif) {
    const { error } = await service.auth.admin.updateUserById(userId, { ban_duration: "none" });
    if (error) {
      console.error("Réactivation Auth :", error.message);
      return NextResponse.json({ error: "Impossible de réactiver le compte" }, { status: 502 });
    }
  }

  const { data: modifies, error: erreurProfil } = await service
    .from("profiles")
    .update({ desactive_le: actif ? null : new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", userId)
    .eq("entreprise_id", profile.entreprise_id)
    .select("id");
  if (erreurProfil?.message.includes("DERNIER_ADMINISTRATEUR")) {
    return NextResponse.json({ error: "L'entreprise doit garder au moins un administrateur actif." }, { status: 409 });
  }
  if (erreurProfil?.message.includes("LIMITE_COMPTES")) {
    return NextResponse.json({ error: "Le nombre de comptes autorisés pour votre entreprise est atteint." }, { status: 409 });
  }
  if (erreurProfil || modifies?.length !== 1) {
    console.error("Activation du compte :", erreurProfil?.message ?? "aucune ligne modifiée");
    return NextResponse.json({ error: "Impossible de modifier le compte" }, { status: 500 });
  }

  let avertissement: string | undefined;
  if (!actif) {
    const { error } = await service.auth.admin.updateUserById(userId, { ban_duration: BANNISSEMENT });
    if (error) {
      console.error("Bannissement Auth :", error.message);
      avertissement = "L'accès aux données est fermé, mais la connexion n'a pas pu être bloquée. Désactivez à nouveau le compte plus tard.";
    }
  }

  await journaliser({
    userId: user.id,
    action: actif ? "reactivate_user" : "deactivate_user",
    resource: "profiles",
    resourceId: userId,
    details: { nom: cible.nom, ...(avertissement ? { connexion_non_bloquee: true } : {}) },
  });

  return NextResponse.json({ success: true, avertissement });
}
