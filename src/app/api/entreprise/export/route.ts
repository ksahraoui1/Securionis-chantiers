import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireApiUser } from "@/lib/supabase/require-api-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { journaliser } from "@/lib/audit";
import { construireExport, decouper, type Fichier } from "@/lib/entreprise/export";

export const maxDuration = 3600;

/** Ouvert par un simple lien : le refus se lit dans la page. */
const refus = (texte: string, status: number) => new Response(texte, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Toutes les données de l'entreprise de l'administrateur connecté. Les lignes
 * et la liste des fichiers viennent de la base sur sa propre session ; la clé
 * de service ne télécharge que les fichiers de cette liste.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const acces = await requireApiUser(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`export-entreprise:${acces.user.id}`, 10, 60 * 60 * 1000))) return refus("Trop d'exports demandés. Réessayez dans une heure.", 429);

  const { data, error } = await supabase.rpc("exporter_fichiers");
  if (error?.code === "42501") return refus("Export réservé à l'administrateur de l'entreprise.", 403);
  if (error) { console.error("Export, fichiers :", error.message); return refus("Export indisponible. Réessayez plus tard.", 503); }
  const parties = decouper((data ?? []) as Fichier[]);
  const partie = Number(new URL(request.url).searchParams.get("partie") ?? "1");
  if (!Number.isInteger(partie) || partie < 1 || partie > parties.length) return refus("Cette partie n'existe pas.", 400);

  try {
    const flux = await construireExport({
      supabase, service: await createServiceClient(), fichiers: parties[partie - 1], partie, parties: parties.length,
      termine: async (bilan) => { await journaliser({ userId: acces.user.id, action: "export_entreprise", resource: "entreprises", details: { partie, parties: parties.length, ...bilan } }); },
    });
    const suffixe = parties.length > 1 ? `-partie-${partie}-sur-${parties.length}` : "";
    return new Response(flux, { headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="export-securionis-${new Date().toISOString().slice(0, 10)}${suffixe}.zip"`,
      "Cache-Control": "private, no-store",
    } });
  } catch (err) {
    console.error("Export de l'entreprise :", err instanceof Error ? err.message : err);
    return refus("Export impossible. Réessayez plus tard.", 500);
  }
}
