import { requireApiUser } from "@/lib/supabase/require-api-user";
import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { journaliser } from "@/lib/audit";

const VALID_ROLES = ["invité", "inspecteur", "administrateur"];

export async function PATCH(request: Request) {
  const supabase = await createClient();

  const { user, response: authResponse } = await requireApiUser(supabase);
  if (authResponse) return authResponse;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, entreprise_id")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "administrateur") {
    return NextResponse.json({ error: "Accès non autorisé" }, { status: 403 });
  }

  // Rate limit: 30 modifications par heure
  if (!(await checkRateLimit(`admin-update-user:${user.id}`, 30, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Trop de requêtes. Réessayez plus tard." }, { status: 429 });
  }

  const { userId, nom, email, role } = await request.json();

  if (!userId) {
    return NextResponse.json({ error: "userId requis" }, { status: 400 });
  }

  // Vérifier que l'utilisateur cible appartient à la même entreprise
  const serviceClient = await createServiceClient();

  const { data: targetProfile } = await serviceClient
    .from("profiles")
    .select("entreprise_id")
    .eq("id", userId)
    .single();

  // Cloisonnement multi-entreprise. La comparaison seule était contournable :
  // `null !== null` vaut false, donc un administrateur sans entreprise pouvait
  // agir sur tout profil sans entreprise, quelle que soit son organisation.
  if (!profile.entreprise_id) {
    return NextResponse.json(
      { error: "Votre compte n'est rattaché à aucune entreprise" },
      { status: 403 }
    );
  }

  if (!targetProfile || targetProfile.entreprise_id !== profile.entreprise_id) {
    return NextResponse.json({ error: "Utilisateur introuvable" }, { status: 404 });
  }

  // Construire l'objet de mise à jour
  const updates: Record<string, string> = {};
  if (nom?.trim()) updates.nom = nom.trim();
  if (role && VALID_ROLES.includes(role)) updates.role = role;
  updates.updated_at = new Date().toISOString();

  if (Object.keys(updates).length <= 1) {
    return NextResponse.json({ error: "Aucune modification" }, { status: 400 });
  }

  const { data: modifies, error: updateError } = await serviceClient
    .from("profiles")
    .update(updates)
    .eq("id", userId)
    .eq("entreprise_id", profile.entreprise_id)
    .select("id");

  if (updateError?.message.includes("DERNIER_ADMINISTRATEUR")) {
    return NextResponse.json({ error: "L'entreprise doit garder au moins un administrateur actif." }, { status: 409 });
  }
  if (updateError || modifies?.length !== 1) {
    console.error("Update user error:", updateError?.message ?? "aucune ligne modifiée");
    return NextResponse.json({ error: "Impossible de modifier l'utilisateur" }, { status: 500 });
  }

  // Si l'email change, mettre à jour dans auth.users aussi
  if (email?.trim()) {
    const { error: authError } = await serviceClient.auth.admin.updateUserById(
      userId,
      { email: email.trim() }
    );

    if (!authError) {
      await serviceClient
        .from("profiles")
        .update({ email: email.trim() })
        .eq("id", userId)
        .eq("entreprise_id", profile.entreprise_id);
    }
  }

  // Audit log
  await journaliser({
    userId: user.id,
    action: "update_user",
    resource: "profiles",
    resourceId: userId,
    details: updates,
  });

  return NextResponse.json({ success: true });
}
