"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { lienContrat } from "@/lib/entreprise/contrat";
import { NOM_MARQUE } from "@/lib/marque";

export interface EtatDepart { demande_le: string; avertie_le: string | null; confirmee: boolean; destruction_le: string }
export interface ContratAccepte { version: number; empreinte: string; acceptee_le: string; nom: string }

const BOUTON = "inline-flex items-center justify-center min-h-touch px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50";
const SECONDAIRE = `${BOUTON} border border-gray-300 text-gray-700 hover:bg-gray-50`;
const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" });
const poids = (o: number) => o < 1e6 ? `${Math.ceil(o / 1e3)} Ko` : o < 1e9 ? `${Math.round(o / 1e6)} Mo` : `${(o / 1e9).toFixed(1).replace(".", ",")} Go`;

export function DepartEntreprise({ nom, possible, etat, contrat, parties, fichiers, octets, visitesOuvertes, dernierExport }: {
  nom: string; possible: boolean; etat: EtatDepart | null; contrat: ContratAccepte | null; parties: number; fichiers: number; octets: number; visitesOuvertes: number;
  dernierExport: { le: string; manquants: number } | null;
}) {
  const router = useRouter();
  const [ouverte, setOuverte] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer(method: "POST" | "DELETE") {
    setEnvoi(true);
    setErreur(null);
    try {
      const reponse = await fetch("/api/entreprise/depart", { method, headers: { "Content-Type": "application/json" }, body: method === "POST" ? JSON.stringify({ nom: saisie }) : undefined });
      if (!reponse.ok) throw new Error((await reponse.json().catch(() => null))?.error ?? `Erreur ${reponse.status}`);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Opération impossible.");
    } finally {
      router.refresh();
      setEnvoi(false);
      setOuverte(false);
      setSaisie("");
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-marine">Export et départ</h1>
      {erreur && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg p-3">{erreur}</p>}

      <section className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
        <h2 className="font-semibold text-marine">Télécharger toutes les données</h2>
        <p className="text-sm text-gray-600">
          Chantiers, visites, non-conformités, rapports, photos, documents et comptes de {nom}, avec un classeur Excel. {fichiers} fichier{fichiers > 1 ? "s" : ""}, {poids(octets)}. Le téléchargement peut durer plusieurs minutes.
        </p>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: parties }, (_, i) => (
            <a key={i} href={`/api/entreprise/export?partie=${i + 1}`} className={`${BOUTON} bg-up text-nuit hover:bg-amber-400 font-bold`}>
              {parties > 1 ? `Télécharger la partie ${i + 1} sur ${parties}` : "Télécharger (ZIP)"}
            </a>
          ))}
        </div>
        {dernierExport && (
          <p className={`text-sm ${dernierExport.manquants ? "text-red-700" : "text-gray-600"}`}>
            Dernier export le {jour(dernierExport.le)}{dernierExport.manquants ? ` : ${dernierExport.manquants} fichier(s) manquant(s), à refaire.` : ", complet."}
          </p>
        )}
      </section>

      {contrat && (
        <section className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
          <h2 className="font-semibold text-marine">Contrat de traitement des données</h2>
          <p className="text-sm text-gray-600 break-words">Version {contrat.version}, acceptée le {jour(contrat.acceptee_le)} par {contrat.nom}.</p>
          <a href={lienContrat(contrat.empreinte)} target="_blank" rel="noopener" className={SECONDAIRE}>Consulter le contrat (PDF)</a>
        </section>
      )}

      <section className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
        <h2 className="font-semibold text-marine">Quitter {NOM_MARQUE}</h2>
        {etat ? (
          <>
            <p className="text-sm text-gray-700">
              Départ enregistré le {jour(etat.demande_le)}. Les données sont en lecture seule et pourront être supprimées définitivement à partir du <strong>{jour(etat.destruction_le)}</strong>.
              {etat.avertie_le ? "" : " Vous recevrez un rappel au moins quinze jours avant."}
            </p>
            {etat.confirmee
              ? <p className="text-sm text-red-700">La suppression est confirmée : elle ne peut plus être annulée.</p>
              : <button type="button" disabled={envoi} onClick={() => envoyer("DELETE")} className={SECONDAIRE}>Annuler le départ</button>}
          </>
        ) : possible ? (
          <>
            <ul className="text-sm text-gray-600 list-disc pl-5 space-y-1">
              <li>Vos données passent aussitôt en lecture seule, pour tous vos comptes.</li>
              <li>Vous pouvez tout consulter et télécharger pendant trois mois, et annuler à tout moment.</li>
              <li>Vous êtes averti quinze jours avant, puis les données et les comptes sont supprimés définitivement.</li>
            </ul>
            <button type="button" disabled={envoi} onClick={() => setOuverte(true)} className={`${BOUTON} border border-red-300 text-red-700 hover:bg-red-50`}>Annoncer le départ</button>
          </>
        ) : <p className="text-sm text-gray-600">Le départ n&apos;est pas disponible pour cette entreprise : ses données ne peuvent pas être supprimées ici.</p>}
      </section>

      <Modal isOpen={ouverte} onClose={() => setOuverte(false)} title="Annoncer le départ ?">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void envoyer("POST"); }}>
          <p className="text-sm text-gray-700">Plus aucun compte de {nom} ne pourra créer ou modifier quoi que ce soit.</p>
          {visitesOuvertes > 0 && (
            <p className="text-sm text-amber-900 bg-amber-50 rounded-lg p-3">
              {visitesOuvertes} visite{visitesOuvertes > 1 ? "s ne sont pas terminées" : " n'est pas terminée"}. Terminez-la{visitesOuvertes > 1 ? "s" : ""} avant, avec les saisies faites hors ligne : elles ne pourront plus être envoyées.
            </p>
          )}
          <div>
            <label htmlFor="nom-depart" className="block text-sm text-gray-700 mb-1">Saisissez « {nom} » pour confirmer</label>
            <input id="nom-depart" autoComplete="off" value={saisie} onChange={(e) => setSaisie(e.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2 min-h-touch" />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setOuverte(false)} className={SECONDAIRE}>Garder l&apos;accès</button>
            <button type="submit" disabled={envoi || saisie.trim() !== nom.trim()} className={`${BOUTON} bg-red-600 text-white hover:bg-red-700`}>Annoncer le départ</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
