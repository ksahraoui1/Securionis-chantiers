import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import { VisiteEnCours } from "./visite-en-cours";
import { signerUrls } from "@/lib/utils/url-signee";
import { SigneEtat } from "@/components/ui/signe-etat";

export default async function VisitePage({
  params,
}: {
  params: Promise<{ id: string; visiteId: string }>;
}) {
  const { id: chantierId, visiteId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Load visite (including categorie_ids)
  const { data: visite } = await supabase
    .from("visites")
    .select("*")
    .eq("id", visiteId)
    .eq("chantier_id", chantierId)
    .single();

  if (!visite) {
    notFound();
  }

  // If visite is already completed, redirect to rapport
  if (visite.statut === "terminee") {
    redirect(`/chantiers/${chantierId}/visites/${visiteId}/rapport`);
  }

  // Load existing reponses keyed by point_controle_id
  const { data: reponses, error: reponsesError } = await supabase
    .from("reponses")
    .select("id, point_controle_id, valeur, remarque, photos, sync_revision")
    .eq("visite_id", visiteId);

  if (reponsesError || !reponses) throw new Error("Les réponses de la visite ne peuvent pas être chargées");

  const existingReponses: Record<
    string,
    { id: string; valeur: string; remarque: string | null; photos: string[]; base_revision?: string | null; local_revision?: string }
  > = {};
  if (reponses) {
    // Le bucket est privé (SEC-03) : les photos déjà enregistrées se servent
    // par URL signée. Un seul appel pour toute la visite.
    const photosAPlat = reponses.flatMap((r) => r.photos ?? []);
    const photosSignees = await signerUrls(supabase, photosAPlat);
    let curseur = 0;

    for (const r of reponses) {
      const nb = (r.photos ?? []).length;
      const photos = photosSignees
        .slice(curseur, curseur + nb)
        .filter((u): u is string => !!u);
      curseur += nb;

      existingReponses[r.point_controle_id] = {
        id: r.id,
        base_revision: r.sync_revision,
        valeur: r.valeur,
        remarque: r.remarque,
        photos,
      };
    }
  }

  // Get categorieIds from the visite record
  const categorieIds: string[] = visite.categorie_ids ?? [];

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  const peutCreerPoint = profile?.role === "administrateur" || profile?.role === "inspecteur";

  const { data: chantier } = await supabase
    .from("chantiers")
    .select("nom")
    .eq("id", chantierId)
    .single();

  return (
    <div>
      <h1 className="text-2xl sm:text-[28px] font-extrabold leading-tight text-marine">
        {chantier?.nom ?? "Chantier"}
      </h1>
      <p className="mt-1 mb-6 flex flex-wrap items-center gap-2 text-[15px] font-medium text-gray-600">
        Visite du {new Date(visite.date_visite).toLocaleDateString("fr-CH")}
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-amber-50 px-2 py-0.5 text-[13px] font-bold text-amber-900">
          <SigneEtat etat="remarques" taille={12} />En cours
        </span>
      </p>
      <VisiteEnCours
        visiteId={visiteId}
        chantierId={chantierId}
        categorieIds={categorieIds}
        existingReponses={existingReponses}
        peutCreerPoint={peutCreerPoint}
      />
    </div>
  );
}
