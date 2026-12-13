import { requireApiUser } from "@/lib/supabase/require-api-user";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getUserRole } from "@/lib/utils/security";
import { verifierRapportVisite } from "@/lib/utils/storage-reference";
import { segmentSur, zipEnFlux, type EntreeZip } from "@/lib/utils/zip-flux";

export const maxDuration = 3600;

/** Ouvert par un simple lien : le refus se lit dans la page. */
const refus = (texte: string, status: number) => new Response(texte, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Tous les rapports des chantiers de l'entreprise, en ZIP produit au fil du
 * téléchargement. Réservé aux administrateurs ; la RLS borne à l'entreprise.
 * GET /api/rapports/export
 */
export async function GET() {
  const supabase = await createClient();
  const { user, response: authResponse } = await requireApiUser(supabase);
  if (authResponse) return authResponse;
  if (!(await checkRateLimit(`rapports-export:${user.id}`, 5, 60 * 60 * 1000))) return refus("Trop d'exports demandés. Réessayez dans une heure.", 429);
  if ((await getUserRole(supabase, user.id)) !== "administrateur") return refus("Export réservé aux administrateurs.", 403);

  const { data: visites, error } = await supabase.from("visites")
    .select("id, rapport_url, date_visite, chantier_id, chantiers(id, nom)")
    .not("rapport_url", "is", null);
  if (error) { console.error("Export rapports, lecture :", error.message); return refus("Export indisponible. Réessayez plus tard.", 503); }
  if (!visites?.length) return refus("Aucun rapport à exporter.", 404);

  const echecs: string[] = [];
  const entrees: EntreeZip[] = visites.map((visite) => {
    const chantier = visite.chantiers as unknown as { id: string; nom: string | null } | null;
    const nom = [
      segmentSur(`${chantier?.id ?? "inconnu"}-${chantier?.nom ?? "Sans chantier"}`),
      segmentSur((visite.date_visite ?? "sans-date").slice(0, 10)),
      `rapport_${visite.id}.pdf`,
    ].join("/");
    return { nom, contenu: async () => {
      try {
        const chemin = verifierRapportVisite(visite.rapport_url!, visite);
        const parametres = { signal: AbortSignal.timeout(30_000), redirect: "error" as const };
        const { data, error: erreur } = await supabase.storage.from("rapports").download(chemin, {}, parametres);
        if (erreur || !data) throw new Error("inaccessible");
        return Buffer.from(await data.arrayBuffer());
      } catch (err) {
        echecs.push(`Visite ${visite.id} : rapport inaccessible ou référence invalide`);
        console.warn(`Rapport non exporté pour la visite ${visite.id}:`, err instanceof Error ? err.message : err);
        return null;
      }
    } };
  });

  const flux = zipEnFlux(entrees, { nom: "MANIFESTE.txt", contenu: async () =>
    `${entrees.length - echecs.length} rapport(s) inclus sur ${entrees.length}.\n${echecs.join("\n")}\n` });
  return new Response(flux, { headers: {
    "Content-Type": "application/zip",
    "Content-Disposition": `attachment; filename="rapports-export-${new Date().toISOString().slice(0, 10)}.zip"`,
    "Cache-Control": "private, no-store",
  } });
}
