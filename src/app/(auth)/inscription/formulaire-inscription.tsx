"use client";

import { useState } from "react";

const CHAMP = "w-full rounded-lg border border-gray-300 px-4 py-3 min-h-touch focus:border-blue-500 focus:ring-1 focus:ring-blue-500";

export function FormulaireInscription({ confidentialite }: { confidentialite: boolean }) {
  const [entreprise, setEntreprise] = useState("");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [envoye, setEnvoye] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function soumettre(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      const reponse = await fetch("/api/inscription", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entreprise, nom, email }),
      });
      if (reponse.ok) setEnvoye(true);
      else setErreur((await reponse.json().catch(() => null))?.error ?? `Inscription impossible (erreur ${reponse.status}).`);
    } catch {
      setErreur("Connexion au serveur impossible. Vérifiez votre réseau puis réessayez.");
    } finally {
      setEnvoi(false);
    }
  }

  if (envoye) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-400 p-5 sm:p-8 text-center" role="status">
        <h1 className="text-xl font-bold text-gray-900">Consultez votre boîte email</h1>
        <p className="text-sm text-gray-600 mt-3 break-words">
          Un message vient de partir vers <strong>{email}</strong>. Ouvrez son lien dans les 24 heures pour choisir votre mot de passe.
        </p>
        <p className="text-sm text-gray-500 mt-3">Rien reçu ? Regardez dans les courriers indésirables.</p>
        <button type="button" onClick={() => setEnvoye(false)} className="mt-4 min-h-touch text-sm text-blue-600 hover:underline">
          Corriger l&apos;adresse ou renvoyer
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-400 p-5 sm:p-8">
      <div className="text-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Inscrire votre entreprise</h1>
        <p className="text-sm text-gray-500 mt-2">Vous en serez l&apos;administrateur et créerez ensuite les comptes de vos contrôleurs.</p>
      </div>
      <form onSubmit={soumettre} className="space-y-4">
        <div>
          <label htmlFor="entreprise" className="block text-sm font-medium text-gray-700 mb-1">Nom de l&apos;entreprise</label>
          <input id="entreprise" value={entreprise} onChange={(e) => setEntreprise(e.target.value)} required minLength={2} maxLength={120} autoComplete="organization" className={CHAMP} />
        </div>
        <div>
          <label htmlFor="nom" className="block text-sm font-medium text-gray-700 mb-1">Vos prénom et nom</label>
          <input id="nom" value={nom} onChange={(e) => setNom(e.target.value)} required minLength={2} maxLength={120} autoComplete="name" className={CHAMP} />
        </div>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">Email professionnel</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="email" className={CHAMP} />
        </div>
        {erreur && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{erreur}</p>}
        <button type="submit" disabled={envoi} className="w-full py-4 min-h-touch bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 text-lg">
          {envoi ? "Envoi..." : "Recevoir le lien"}
        </button>
      </form>
      {confidentialite && (
        <p className="text-sm text-gray-600 mt-4">
          Ces données servent à ouvrir votre espace.{" "}
          <a href="/confidentialite" target="_blank" rel="noopener" className="inline-flex items-center min-h-touch text-blue-600 hover:underline">Déclaration de confidentialité</a>
        </p>
      )}
      <p className="text-center text-sm text-gray-500 mt-6">
        Déjà un compte ? <a href="/login" className="inline-flex items-center min-h-touch text-blue-600 hover:underline">Se connecter</a>
      </p>
    </div>
  );
}
