"use client";

import { useEffect, useState } from "react";
import { lienContrat, type Contrat } from "@/lib/entreprise/contrat";
import { validatePassword } from "@/lib/utils/security";

const CHAMP = "w-full rounded-lg border border-gray-300 px-4 py-3 min-h-touch focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
interface Demande { entreprise: string; nom: string; email: string; contrat: Contrat }

async function appeler(route: string, corps: object): Promise<{ donnees: Demande | null; erreur: string | null }> {
  try {
    const reponse = await fetch(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
    const donnees = await reponse.json().catch(() => null);
    return reponse.ok ? { donnees, erreur: null } : { donnees: null, erreur: donnees?.error ?? `Erreur ${reponse.status}.` };
  } catch {
    return { donnees: null, erreur: "Connexion au serveur impossible. Rechargez la page." };
  }
}

export default function PageConfirmation() {
  const [jeton, setJeton] = useState("");
  const [demande, setDemande] = useState<Demande | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [accepte, setAccepte] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [termine, setTermine] = useState(false);

  useEffect(() => {
    // Le jeton voyage dans le fragment : le serveur ne le voit qu'ici, en POST.
    const valeur = new URLSearchParams(window.location.hash.slice(1)).get("jeton") ?? "";
    void appeler("/api/inscription/verifier", { jeton: valeur }).then(({ donnees, erreur: echec }) => {
      setJeton(valeur);
      setDemande(donnees);
      setRefus(echec);
    });
  }, []);

  async function soumettre(e: React.FormEvent) {
    e.preventDefault();
    if (!demande) return;
    const invalide = validatePassword(motDePasse);
    if (invalide) { setErreur(`${invalide}.`); return; }
    if (motDePasse !== confirmation) { setErreur("Les mots de passe ne correspondent pas."); return; }
    setErreur(null);
    setEnvoi(true);
    const { erreur: echec } = await appeler("/api/inscription/confirmer", { jeton, motDePasse, contrat: demande.contrat.empreinte });
    setEnvoi(false);
    if (echec) { setErreur(echec); return; }
    window.history.replaceState(null, "", window.location.pathname);
    setTermine(true);
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-400 p-5 sm:p-8">
      {termine ? (
        <div className="text-center" role="status">
          <h1 className="text-xl font-bold text-gray-900">Votre espace est prêt</h1>
          <p className="text-sm text-gray-600 mt-3">Connectez-vous avec votre adresse email et le mot de passe choisi.</p>
          <p className="text-sm text-gray-600 mt-2">Votre checklist est en place. Les documents de référence arrivent dans les prochaines minutes.</p>
          <a href="/login" className="mt-6 flex items-center justify-center w-full min-h-touch py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700">Se connecter</a>
        </div>
      ) : refus ? (
        <div className="text-center" role="alert">
          <h1 className="text-xl font-bold text-gray-900">Inscription impossible</h1>
          <p className="text-sm text-gray-600 mt-3">{refus}</p>
          <a href="/inscription" className="mt-4 inline-flex items-center min-h-touch text-sm text-blue-600 hover:underline">Recommencer l&apos;inscription</a>
        </div>
      ) : !demande ? (
        <p className="text-center text-sm text-gray-500">Vérification du lien...</p>
      ) : (
        <>
          <div className="text-center mb-6">
            <h1 className="text-xl font-bold text-gray-900 break-words">{demande.entreprise}</h1>
            <p className="text-sm text-gray-500 mt-2 break-words">{demande.nom} — {demande.email}</p>
          </div>
          <form onSubmit={soumettre} className="space-y-4">
            <input type="hidden" name="username" autoComplete="username" value={demande.email} readOnly />
            <div>
              <label htmlFor="mdp" className="block text-sm font-medium text-gray-700 mb-1">Choisissez un mot de passe</label>
              <input id="mdp" type="password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} required maxLength={72} autoComplete="new-password" className={CHAMP} />
              <p className="text-xs text-gray-500 mt-1">Au moins 8 caractères, avec une minuscule, une majuscule et un chiffre.</p>
            </div>
            <div>
              <label htmlFor="mdp2" className="block text-sm font-medium text-gray-700 mb-1">Confirmez le mot de passe</label>
              <input id="mdp2" type="password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required maxLength={72} autoComplete="new-password" className={CHAMP} />
            </div>
            <div className="rounded-lg border border-gray-300 p-3">
              <a href={lienContrat(demande.contrat.empreinte)} target="_blank" rel="noopener" className="inline-flex items-center min-h-touch text-sm text-blue-600 hover:underline">
                Lire le contrat de traitement des données (PDF, version {demande.contrat.version})
              </a>
              <label className="flex items-start gap-3 min-h-touch py-2 text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} required className="mt-0.5 h-5 w-5 shrink-0" />
                <span className="min-w-0 break-words">J&apos;ai lu ce contrat et je l&apos;accepte au nom de « {demande.entreprise} ». J&apos;ai le pouvoir d&apos;engager cette entreprise.</span>
              </label>
            </div>
            {erreur && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{erreur}</p>}
            <button type="submit" disabled={envoi} className="w-full py-4 min-h-touch bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 text-lg">
              {envoi ? "Création..." : "Créer mon espace"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
