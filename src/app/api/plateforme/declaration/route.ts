import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerSuperutilisateur } from "@/lib/entreprise/superutilisateur";
import { normaliserDeclaration, TAILLE_MAX_DECLARATION, verifierDeclaration } from "@/lib/confidentialite";
import { TROP } from "@/lib/entreprise/inscription";

const REFUS = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Publie une version de la déclaration. Elle est visible aussitôt et ne se modifie plus. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const acces = await exigerSuperutilisateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme-declaration:${acces.user.id}`, 10, 60 * 60 * 1000))) return TROP();
  // Quatre octets au plus par caractère, échappements JSON compris en marge.
  if (Number(request.headers.get("content-length") ?? 0) > TAILLE_MAX_DECLARATION * 4) return REFUS("Le texte est trop long.", 413);
  const texte = (await request.json().catch(() => null))?.texte;
  if (typeof texte !== "string") return REFUS("Choisissez le texte de la déclaration (fichier .md).", 400);
  const erreurs = verifierDeclaration(texte);
  if (erreurs.length) return REFUS(erreurs.join(" "), 400);

  // Session réelle : la base revérifie le compte et le second facteur.
  const { data: version, error } = await supabase.rpc("plateforme_publier_declaration", { p_texte: normaliserDeclaration(texte) });
  if (error) {
    console.error("Publication de la déclaration :", error.message);
    return REFUS("Publication impossible. Rien n'a été modifié.", 500);
  }
  return NextResponse.json({ version });
}
