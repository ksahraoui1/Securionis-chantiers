import { after, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { validatePassword } from "@/lib/utils/security";
import { copierDocumentsDepart } from "@/lib/entreprise/documents-depart";
import { cleAppelant, CONTRAT_CHANGE, empreinte, FERMEES, jetonValide, LIEN_INVALIDE, lireCorps, TROP } from "@/lib/entreprise/inscription";

const INDISPONIBLE = () => NextResponse.json(
  { error: "L'inscription n'a pas pu être terminée. Réessayez avec le même lien." }, { status: 503 },
);

/**
 * Seconde étape : le lien prouve l'adresse, l'utilisateur choisit son mot de
 * passe et accepte le contrat affiché. Le compte Auth est créé d'abord, sans entreprise donc sans aucun droit ;
 * la base crée ensuite l'entreprise, sa checklist et y rattache le compte en une
 * transaction. Les documents de départ suivent après la réponse.
 *
 * Un compte resté sans entreprise n'est jamais supprimé ici : après une réponse
 * perdue, il pourrait être déjà rattaché. Le même lien reprend où il en était.
 */
export async function POST(request: Request) {
  if (!(await checkRateLimit(`inscription-fin:${cleAppelant(request)}`, 10, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  const jeton = corps?.jeton;
  const motDePasse = corps?.motDePasse;
  if (!jetonValide(jeton)) return LIEN_INVALIDE();
  if (typeof motDePasse !== "string" || motDePasse.length > 72) {
    return NextResponse.json({ error: "Mot de passe invalide (72 caractères au plus)." }, { status: 400 });
  }
  const erreurMotDePasse = validatePassword(motDePasse);
  if (erreurMotDePasse) return NextResponse.json({ error: `${erreurMotDePasse}.` }, { status: 400 });

  const contrat = corps?.contrat;
  if (typeof contrat !== "string" || !/^[0-9a-f]{64}$/.test(contrat)) {
    return NextResponse.json({ error: "Acceptez le contrat de traitement des données pour continuer." }, { status: 400 });
  }

  const service = await createServiceClient();
  const hash = empreinte(jeton);
  const { data: demande, error: erreurLecture } = await service.rpc("lire_inscription_entreprise", { p_jeton_hash: hash });
  if (erreurLecture) return INDISPONIBLE();
  if (!demande) return LIEN_INVALIDE();
  if (!demande.ouverte) return FERMEES();
  // La base revérifie sous verrou ; ici, aucun compte n'est créé pour rien.
  if (demande.contrat?.empreinte !== contrat) return CONTRAT_CHANGE();

  let utilisateur: string | null = demande.compte;
  if (utilisateur) {
    const { error } = await service.auth.admin.updateUserById(utilisateur, { password: motDePasse });
    if (error) { console.error("Inscription, reprise du compte :", error.message); return INDISPONIBLE(); }
  } else {
    const { data, error } = await service.auth.admin.createUser({
      email: demande.email, password: motDePasse, email_confirm: true,
      // Marqueur exigé par la base (migrations 053 et 072).
      app_metadata: { cree_par: "inscription" },
      user_metadata: { nom: demande.nom },
    });
    if (error || !data.user) { console.error("Inscription, création du compte :", error?.message); return INDISPONIBLE(); }
    utilisateur = data.user.id;
  }

  const { data: entreprise, error } = await service.rpc("finaliser_inscription_entreprise", { p_jeton_hash: hash, p_utilisateur: utilisateur, p_contrat: contrat });
  if (error?.message.includes("INSCRIPTIONS_FERMEES")) return FERMEES();
  if (error?.message.includes("CONTRAT_DIFFERENT")) return CONTRAT_CHANGE();
  if (error?.message.includes("INSCRIPTION_INVALIDE")) return LIEN_INVALIDE();
  if (error || !entreprise) { console.error("Inscription, création de l'entreprise :", error?.message); return INDISPONIBLE(); }
  after(async () => {
    // Second passage pour une erreur passagère ; au-delà, l'espace Plateforme
    // montre ce qui manque et permet de reprendre.
    if (await copierDocumentsDepart(entreprise) !== 0) await copierDocumentsDepart(entreprise);
  });
  return NextResponse.json({ success: true });
}
