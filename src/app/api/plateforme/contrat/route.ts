import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerSuperutilisateur } from "@/lib/entreprise/superutilisateur";
import { TAILLE_MAX_CONTRAT } from "@/lib/entreprise/contrat";
import { TROP } from "@/lib/entreprise/inscription";

const REFUS = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Publie une version du contrat. Elle s'applique aussitôt et ne se modifie plus. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const acces = await exigerSuperutilisateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme-contrat:${acces.user.id}`, 10, 60 * 60 * 1000))) return TROP();
  // Marge pour l'enveloppe multipart ; la taille exacte est contrôlée ensuite.
  if (Number(request.headers.get("content-length") ?? 0) > TAILLE_MAX_CONTRAT + 100_000) return REFUS("Le PDF dépasse 3 Mo.", 413);
  const fichier = (await request.formData().catch(() => null))?.get("fichier");
  if (!(fichier instanceof File)) return REFUS("Choisissez le contrat au format PDF.", 400);
  if (fichier.size > TAILLE_MAX_CONTRAT) return REFUS("Le PDF dépasse 3 Mo.", 413);
  const octets = Buffer.from(await fichier.arrayBuffer());
  if (octets.length < 100 || octets.subarray(0, 5).toString("latin1") !== "%PDF-") return REFUS("Ce fichier n'est pas un PDF.", 400);

  // Session réelle : la base revérifie le compte et le second facteur.
  const { data: version, error } = await supabase.rpc("plateforme_publier_contrat", { p_fichier: octets.toString("base64") });
  if (error?.message.includes("CONTRAT_DEJA_PUBLIE")) return REFUS("Ce fichier correspond à une ancienne version. Publiez le nouveau contrat.", 409);
  if (error) {
    console.error("Publication du contrat :", error.message);
    return REFUS("Publication impossible. Rien n'a été modifié.", 500);
  }
  return NextResponse.json({ version });
}
