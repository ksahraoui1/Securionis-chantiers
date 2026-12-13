import { requireApiUser } from "@/lib/supabase/require-api-user";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getUserRole, isAllowedSupabaseUrl } from "@/lib/utils/security";
import { signerUrl } from "@/lib/utils/url-signee";
import { segmentSur, zipEnFlux, type EntreeZip } from "@/lib/utils/zip-flux";

export const maxDuration = 3600;

/** Ouvert par un simple lien : le refus se lit dans la page. */
const refus = (texte: string, status: number) => new Response(texte, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

type Reponse = {
  photos: string[] | null;
  visites: { id: string; date_visite: string | null; chantiers: { id: string; nom: string | null } | null } | null;
  points_controle: { id: string; intitule: string | null } | null;
};

/**
 * Toutes les photos des chantiers de l'entreprise, en ZIP produit au fil du
 * téléchargement. Réservé aux administrateurs ; la RLS borne à l'entreprise.
 * GET /api/photos/export
 */
export async function GET() {
  const supabase = await createClient();
  const { user, response: authResponse } = await requireApiUser(supabase);
  if (authResponse) return authResponse;
  if (!(await checkRateLimit(`photos-export:${user.id}`, 5, 60 * 60 * 1000))) return refus("Trop d'exports demandés. Réessayez dans une heure.", 429);
  if ((await getUserRole(supabase, user.id)) !== "administrateur") return refus("Export réservé aux administrateurs.", 403);

  const { data, error } = await supabase.from("reponses")
    .select("photos, visites(id, date_visite, chantiers(id, nom)), points_controle(id, intitule)")
    .not("photos", "is", null);
  if (error) { console.error("Export photos, lecture :", error.message); return refus("Export indisponible. Réessayez plus tard.", 503); }

  const vues = new Set<string>();
  const echecs: string[] = [];
  const entrees: EntreeZip[] = [];
  for (const r of (data ?? []) as unknown as Reponse[]) {
    if (!Array.isArray(r.photos) || !r.visites || !r.points_controle) continue;
    const chantier = r.visites.chantiers;
    const dossier = [
      segmentSur(`${chantier?.id ?? "inconnu"}-${chantier?.nom ?? "Sans chantier"}`),
      segmentSur((r.visites.date_visite ?? "sans-date").slice(0, 10)),
      segmentSur(`${r.points_controle.id}-${(r.points_controle.intitule ?? "Sans point").slice(0, 50)}`),
    ].join("/");
    for (const url of r.photos) {
      if (vues.has(url)) continue;
      vues.add(url);
      // Anti-SSRF : `reponses.photos` vient de la base ; seul l'hôte du projet est accepté.
      if (!isAllowedSupabaseUrl(url)) { echecs.push(`${dossier} : adresse refusée`); continue; }
      const nom = `${dossier}/${segmentSur(new URL(url).pathname.split("/").pop() || "photo.jpg")}`;
      entrees.push({ nom, contenu: async () => {
        try {
          // Bucket privé : signer avant de télécharger.
          const signee = await signerUrl(supabase, url);
          if (!signee) throw new Error("signature impossible");
          const r = await fetch(signee, { signal: AbortSignal.timeout(30_000), redirect: "error" });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return Buffer.from(await r.arrayBuffer());
        } catch (err) {
          echecs.push(`${nom} : ${err instanceof Error ? err.message : "illisible"}`);
          return null;
        }
      } });
    }
  }
  if (!entrees.length) return refus("Aucune photo à exporter.", 404);

  const flux = zipEnFlux(entrees, { nom: "MANIFESTE.txt", contenu: async () =>
    `${entrees.length - echecs.length} photo(s) incluse(s) sur ${vues.size}.\n${echecs.join("\n")}\n` });
  return new Response(flux, { headers: {
    "Content-Type": "application/zip",
    "Content-Disposition": `attachment; filename="photos-export-${new Date().toISOString().slice(0, 10)}.zip"`,
    "Cache-Control": "private, no-store",
  } });
}
