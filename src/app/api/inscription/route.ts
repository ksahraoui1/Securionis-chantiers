import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { emailValide } from "@/lib/facturation/email";
import { envoyerCompteExistant, envoyerConfirmationInscription } from "@/lib/email/inscription";
import { cleAppelant, empreinte, FERMEES, inscriptionsOuvertes, ligne, lireCorps, nouveauJeton, TROP } from "@/lib/entreprise/inscription";

const HEURE = 60 * 60 * 1000;

/**
 * Première étape : l'adresse reçoit un lien. Aucun compte n'est créé ici, et la
 * réponse est la même que l'adresse ait déjà un compte ou non.
 */
export async function POST(request: Request) {
  if (!(await checkRateLimit(`inscription-ip:${cleAppelant(request)}`, 5, HEURE))) return TROP();
  const corps = await lireCorps(request);
  const entreprise = ligne(corps?.entreprise, 2, 120);
  const nom = ligne(corps?.nom, 2, 120);
  const email = typeof corps?.email === "string" ? corps.email.trim().toLowerCase() : "";
  if (!entreprise || !nom || !emailValide(email)) {
    return NextResponse.json({ error: "Vérifiez le nom de l'entreprise, votre nom et votre adresse email." }, { status: 400 });
  }
  if (!(await inscriptionsOuvertes())) return FERMEES();
  if (!(await checkRateLimit(`inscription-email:${empreinte(email)}`, 3, HEURE))
    || !(await checkRateLimit("inscription-total", 30, HEURE))) return TROP();

  const { jeton, hash } = nouveauJeton();
  const { data: resultat, error } = await (await createServiceClient()).rpc("preparer_inscription_entreprise", {
    p_entreprise: entreprise, p_nom: nom, p_email: email, p_jeton_hash: hash,
  });
  if (resultat === "fermee") return FERMEES();
  if (error || (resultat !== "creee" && resultat !== "compte_existant")) {
    console.error("Inscription :", error?.message ?? "réponse inattendue");
    return NextResponse.json({ error: "Inscription impossible pour le moment. Réessayez plus tard." }, { status: 503 });
  }
  try {
    if (resultat === "creee") await envoyerConfirmationInscription(email, jeton);
    else await envoyerCompteExistant(email);
  } catch (err) {
    console.error("Email d'inscription :", err instanceof Error ? err.message : "échec");
    return NextResponse.json({ error: "L'email n'a pas pu être envoyé. Réessayez dans quelques minutes." }, { status: 502 });
  }
  return NextResponse.json({ success: true });
}
