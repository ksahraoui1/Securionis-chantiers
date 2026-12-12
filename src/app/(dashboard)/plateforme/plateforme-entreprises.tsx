"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { lienContrat, type Contrat } from "@/lib/entreprise/contrat";

interface Entreprise {
  id: string; nom: string; depuis: string; inscrite: boolean; suspendue_le: string | null;
  max_comptes: number | null; max_emails_jour: number | null; max_ia_mois: number | null; ia_mois: number; protegee: boolean; comptes: number; documents_manquants: number; contrat_version: number | null;
}
export interface Depart {
  entreprise_id: string; nom: string; demande_le: string; prevue_le: string; avertie_le: string | null; possible_le: string | null; possible: boolean;
  confirmee_le: string | null; detruite_le: string | null; dernier_export_le: string | null; fichiers_restants: number;
}
export interface EtatPlateforme { inscriptions_ouvertes: boolean; max_entreprises: number; contrat: Contrat | null; entreprises: Entreprise[] }

const BOUTON = "min-h-touch px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50";
const SECONDAIRE = `${BOUTON} border border-gray-300 text-gray-700 hover:bg-gray-50`;
const DANGER = `${BOUTON} bg-red-600 text-white hover:bg-red-700`;
const PRINCIPAL = `${BOUTON} bg-blue-600 text-white hover:bg-blue-700`;
const CHAMP = "w-full rounded-lg border border-gray-300 px-3 py-2 min-h-touch";
const date = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Zurich" });
const limite = (texte: string) => texte.trim() === "" ? null : Number(texte);

export function PlateformeEntreprises({ etat, departs, children }: { etat: EtatPlateforme; departs: Depart[]; children?: React.ReactNode }) {
  const router = useRouter();
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [plafond, setPlafond] = useState(String(etat.max_entreprises));
  const [ouverture, setOuverture] = useState(false);
  const [suspension, setSuspension] = useState<Entreprise | null>(null);
  const [limites, setLimites] = useState<Entreprise | null>(null);
  const [comptes, setComptes] = useState("");
  const [emails, setEmails] = useState("");
  const [ia, setIa] = useState("");
  const [decision, setDecision] = useState<{ id: string; nom: string; type: "depart" | "destruction" } | null>(null);
  const [saisie, setSaisie] = useState("");
  const [contrat, setContrat] = useState<File | null>(null);
  const [publication, setPublication] = useState(false);
  const detruites = departs.filter((d) => d.detruite_le);
  const inscrites = etat.entreprises.filter((e) => e.inscrite).length;

  async function envoyer(route: string, corps: object | FormData, method = "PATCH") {
    setEnvoi(true);
    setErreur(null);
    try {
      const reponse = await fetch(route, corps instanceof FormData ? { method, body: corps }
        : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
      if (!reponse.ok) throw new Error((await reponse.json().catch(() => null))?.error ?? `Erreur ${reponse.status}`);
      if (corps instanceof FormData) setContrat(null);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Modification impossible.");
    } finally {
      router.refresh();
      setEnvoi(false);
      setOuverture(false);
      setSuspension(null);
      setLimites(null);
      setDecision(null);
      setPublication(false);
      setSaisie("");
    }
  }
  function publier() {
    if (!contrat) return;
    const corps = new FormData();
    corps.set("fichier", contrat);
    void envoyer("/api/plateforme/contrat", corps, "POST");
  }
  const regler = (ouvertes: boolean) => envoyer("/api/plateforme/reglages", { ouvertes, maxEntreprises: Number(plafond) });
  const modifier = (e: Entreprise, changement: Partial<{ suspendue: boolean; maxComptes: number | null; maxEmailsJour: number | null; maxIaMois: number | null }>) =>
    envoyer("/api/plateforme/entreprise", {
      entrepriseId: e.id, suspendue: e.suspendue_le !== null, maxComptes: e.max_comptes, maxEmailsJour: e.max_emails_jour, maxIaMois: e.max_ia_mois, ...changement,
    });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Plateforme</h1>
        <p className="text-sm text-gray-600 mt-1">
          Nom, état et nombre de comptes de chaque entreprise. Leurs chantiers, visites et rapports ne vous sont pas accessibles.
        </p>
      </div>
      {erreur && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg p-3">{erreur}</p>}

      <section className="bg-white rounded-lg border border-gray-200 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-gray-900">
              Inscriptions {etat.inscriptions_ouvertes ? "ouvertes" : "fermées"}
            </h2>
            <p className="text-sm text-gray-600">
              {inscrites} entreprise{inscrites > 1 ? "s" : ""} inscrite{inscrites > 1 ? "s" : ""} sur {etat.max_entreprises} acceptées.
            </p>
          </div>
          {etat.inscriptions_ouvertes
            ? <button type="button" disabled={envoi} onClick={() => regler(false)} className={SECONDAIRE}>Fermer les inscriptions</button>
            : <button type="button" disabled={envoi || !etat.contrat} onClick={() => setOuverture(true)} className={PRINCIPAL}>Ouvrir les inscriptions</button>}
        </div>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void regler(etat.inscriptions_ouvertes); }}>
          <div>
            <label htmlFor="plafond" className="block text-sm text-gray-700 mb-1">Nombre maximal d&apos;entreprises</label>
            <input id="plafond" type="number" min={0} max={10000} required value={plafond} onChange={(e) => setPlafond(e.target.value)} className={CHAMP} />
          </div>
          <button type="submit" disabled={envoi || Number(plafond) === etat.max_entreprises} className={SECONDAIRE}>Enregistrer</button>
        </form>
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
        <h2 className="font-semibold text-gray-900">Contrat de traitement des données</h2>
        {etat.contrat ? (
          <div className="text-sm text-gray-600">
            <p>Version {etat.contrat.version}, publiée le {date(etat.contrat.publie_le)}. Chaque nouvelle entreprise doit l&apos;accepter.</p>
            <a href={lienContrat(etat.contrat.empreinte)} target="_blank" rel="noopener" className="inline-flex items-center min-h-touch text-blue-600 hover:underline">Consulter (PDF)</a>
          </div>
        ) : <p className="text-sm text-amber-800">Aucun contrat publié : les inscriptions ne peuvent pas être ouvertes.</p>}
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setPublication(true); }}>
          <div className="min-w-0">
            <label htmlFor="contrat" className="block text-sm text-gray-700 mb-1">{etat.contrat ? "Nouvelle version" : "Contrat validé"} (PDF, 3 Mo au plus)</label>
            <input id="contrat" key={etat.contrat?.version ?? 0} type="file" accept="application/pdf,.pdf" required onChange={(e) => setContrat(e.target.files?.[0] ?? null)} className={`${CHAMP} text-sm`} />
          </div>
          <button type="submit" disabled={envoi || !contrat} className={SECONDAIRE}>Publier</button>
        </form>
      </section>

      {children}

      <ul className="space-y-3">
        {etat.entreprises.map((e) => {
          const depart = departs.find((d) => d.entreprise_id === e.id && !d.detruite_le);
          return (
          <li key={e.id} className="bg-white rounded-lg border border-gray-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-gray-900 break-words">
                {e.nom}{" "}
                <span className={`ml-1 inline-block rounded px-2 py-0.5 text-xs ${e.suspendue_le ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}>
                  {e.suspendue_le ? `Suspendue le ${date(e.suspendue_le)}` : "Active"}
                </span>
              </p>
              <p className="text-sm text-gray-600">
                Depuis le {date(e.depuis)} · {e.comptes} compte{e.comptes > 1 ? "s" : ""} actif{e.comptes > 1 ? "s" : ""}{e.max_comptes === null ? "" : ` sur ${e.max_comptes}`}
                {" · "}{e.max_emails_jour === null ? "emails sans limite" : `${e.max_emails_jour} emails par jour`}
                {e.contrat_version === null ? "" : ` · contrat version ${e.contrat_version} accepté`}
                {" · "}{e.max_ia_mois === null ? "IA sans limite" : `IA : ${e.ia_mois} demande${e.ia_mois > 1 ? "s" : ""} sur ${e.max_ia_mois} ce mois`}
              </p>
              {depart && (
                <p className="mt-2 text-sm text-amber-800">
                  Départ enregistré le {date(depart.demande_le)}, en lecture seule.{" "}
                  {depart.possible_le
                    ? `Avertie le ${date(depart.avertie_le!)}. Suppression possible à partir du ${date(depart.possible_le)}.`
                    : `Suppression prévue le ${date(depart.prevue_le)}, au plus tôt quinze jours après l'avertissement.`}{" "}
                  {depart.dernier_export_le ? `Dernier export : ${date(depart.dernier_export_le)}.` : "Aucun export téléchargé."}
                </p>
              )}
              {e.documents_manquants > 0 && !depart && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-amber-800">
                  <span>{e.documents_manquants} document{e.documents_manquants > 1 ? "s" : ""} de départ encore à copier</span>
                  <button type="button" disabled={envoi} className={SECONDAIRE} onClick={() => envoyer("/api/plateforme/documents", { entrepriseId: e.id }, "POST")}>
                    {envoi ? "En cours…" : "Reprendre la copie"}
                  </button>
                </div>
              )}
            </div>
            {e.protegee ? <span className="text-sm text-gray-500">Votre entreprise</span> : (
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={envoi} className={SECONDAIRE} onClick={() => {
                  setComptes(e.max_comptes?.toString() ?? ""); setEmails(e.max_emails_jour?.toString() ?? ""); setIa(e.max_ia_mois?.toString() ?? ""); setLimites(e);
                }}>Limites</button>
                {e.suspendue_le
                  ? <button type="button" disabled={envoi} onClick={() => modifier(e, { suspendue: false })} className={SECONDAIRE}>Rétablir l&apos;accès</button>
                  : <button type="button" disabled={envoi} onClick={() => setSuspension(e)} className={`${BOUTON} border border-red-300 text-red-700 hover:bg-red-50`}>Suspendre</button>}
                {!depart && e.inscrite && <button type="button" disabled={envoi} className={SECONDAIRE} onClick={() => setDecision({ id: e.id, nom: e.nom, type: "depart" })}>Enregistrer le départ</button>}
                {depart && !depart.confirmee_le && <button type="button" disabled={envoi} className={SECONDAIRE} onClick={() => envoyer("/api/plateforme/depart", { entrepriseId: e.id }, "DELETE")}>Annuler le départ</button>}
                {depart?.possible && <button type="button" disabled={envoi} className={DANGER} onClick={() => setDecision({ id: e.id, nom: depart.nom, type: "destruction" })}>Supprimer définitivement</button>}
              </div>
            )}
          </li>
          );
        })}
      </ul>

      {detruites.length > 0 && (
        <section className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
          <h2 className="font-semibold text-gray-900">Entreprises supprimées</h2>
          <ul className="space-y-2 text-sm text-gray-600">
            {detruites.map((d) => (
              <li key={d.entreprise_id} className="break-words">
                {d.nom} · départ le {date(d.demande_le)} · avertie le {d.avertie_le && date(d.avertie_le)} · supprimée le {d.detruite_le && date(d.detruite_le)}
                {d.fichiers_restants > 0 && <span className="text-amber-800"> · {d.fichiers_restants} fichier{d.fichiers_restants > 1 ? "s" : ""} encore à retirer</span>}
              </li>
            ))}
          </ul>
          {detruites.some((d) => d.fichiers_restants > 0) && (
            <button type="button" disabled={envoi} className={SECONDAIRE} onClick={() => envoyer("/api/plateforme/destruction", {})}>{envoi ? "En cours…" : "Reprendre le retrait des fichiers"}</button>
          )}
        </section>
      )}

      <Modal isOpen={ouverture} onClose={() => setOuverture(false)} title="Ouvrir les inscriptions ?">
        <p className="text-sm text-gray-700">Toute personne disposant d&apos;une adresse email pourra créer une entreprise et utiliser l&apos;application immédiatement.</p>
        <div className="flex flex-wrap gap-3 mt-4">
          <button type="button" onClick={() => setOuverture(false)} className={SECONDAIRE}>Annuler</button>
          <button type="button" disabled={envoi} onClick={() => regler(true)} className={PRINCIPAL}>Ouvrir</button>
        </div>
      </Modal>
      <Modal isOpen={publication} onClose={() => setPublication(false)} title="Publier ce contrat ?">
        <p className="text-sm text-gray-700 break-words">
          « {contrat?.name} » s&apos;appliquera aussitôt aux nouvelles inscriptions. Publiez seulement la version relue et complétée : une version publiée ne peut être ni modifiée ni retirée, seulement remplacée par une suivante.
          {etat.contrat ? " Les entreprises déjà inscrites gardent la version qu'elles ont acceptée ; prévenez-les vous-même du changement." : ""}
        </p>
        <div className="flex flex-wrap gap-3 mt-4">
          <button type="button" onClick={() => setPublication(false)} className={SECONDAIRE}>Annuler</button>
          <button type="button" disabled={envoi} onClick={publier} className={PRINCIPAL}>{envoi ? "En cours…" : "Publier"}</button>
        </div>
      </Modal>
      <Modal isOpen={suspension !== null} onClose={() => setSuspension(null)} title="Suspendre l'entreprise ?">
        <p className="text-sm text-gray-700 break-words">Les comptes de « {suspension?.nom} » perdront immédiatement tout accès. Aucune donnée n&apos;est effacée et vous pourrez rétablir l&apos;accès.</p>
        <div className="flex flex-wrap gap-3 mt-4">
          <button type="button" onClick={() => setSuspension(null)} className={SECONDAIRE}>Annuler</button>
          <button type="button" disabled={envoi} onClick={() => suspension && modifier(suspension, { suspendue: true })} className={`${BOUTON} bg-red-600 text-white hover:bg-red-700`}>Suspendre</button>
        </div>
      </Modal>
      <Modal isOpen={decision !== null} onClose={() => { setDecision(null); setSaisie(""); }} title={decision?.type === "destruction" ? "Supprimer définitivement ?" : "Enregistrer le départ ?"}>
        {decision && (
          <form className="space-y-4" onSubmit={(ev) => {
            ev.preventDefault();
            void envoyer(decision.type === "destruction" ? "/api/plateforme/destruction" : "/api/plateforme/depart", { entrepriseId: decision.id, nom: saisie }, "POST");
          }}>
            <p className="text-sm text-gray-700 break-words">
              {decision.type === "destruction"
                ? `Les chantiers, visites, rapports, photos, documents et comptes de « ${decision.nom} » seront effacés. Cette action est irréversible : personne ne pourra les récupérer.`
                : `Les données de « ${decision.nom} » passeront en lecture seule et l'entreprise en sera avertie par email. Rien n'est effacé ; la suppression demandera votre confirmation dans trois mois.`}
            </p>
            <div>
              <label htmlFor="nom-decision" className="block text-sm text-gray-700 mb-1">Saisissez « {decision.nom} » pour confirmer</label>
              <input id="nom-decision" autoComplete="off" value={saisie} onChange={(ev) => setSaisie(ev.target.value)} className={CHAMP} />
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => { setDecision(null); setSaisie(""); }} className={SECONDAIRE}>Annuler</button>
              <button type="submit" disabled={envoi || saisie.trim() !== decision.nom.trim()} className={DANGER}>
                {envoi ? "En cours…" : decision.type === "destruction" ? "Supprimer définitivement" : "Enregistrer le départ"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal isOpen={limites !== null} onClose={() => setLimites(null)} title={`Limites — ${limites?.nom ?? ""}`}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (limites) void modifier(limites, { maxComptes: limite(comptes), maxEmailsJour: limite(emails), maxIaMois: limite(ia) }); }}>
          <div>
            <label htmlFor="max-comptes" className="block text-sm text-gray-700 mb-1">Comptes actifs (vide = sans limite)</label>
            <input id="max-comptes" type="number" min={1} max={1000} value={comptes} onChange={(e) => setComptes(e.target.value)} className={CHAMP} />
          </div>
          <div>
            <label htmlFor="max-emails" className="block text-sm text-gray-700 mb-1">Destinataires d&apos;emails par jour (vide = sans limite)</label>
            <input id="max-emails" type="number" min={1} max={10000} value={emails} onChange={(e) => setEmails(e.target.value)} className={CHAMP} />
          </div>
          <div>
            <label htmlFor="max-ia" className="block text-sm text-gray-700 mb-1">Demandes à l&apos;IA par mois (vide = sans limite)</label>
            <input id="max-ia" type="number" min={1} max={100000} value={ia} onChange={(e) => setIa(e.target.value)} className={CHAMP} />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setLimites(null)} className={SECONDAIRE}>Annuler</button>
            <button type="submit" disabled={envoi} className={PRINCIPAL}>Enregistrer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
