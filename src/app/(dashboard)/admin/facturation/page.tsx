"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { formatDate, formatMontant, libellePeriode, moisPrecedent } from "@/lib/facturation/format";
import type { ResultatGeneration } from "@/lib/facturation/donnees";

interface LigneListe {
  id: string;
  numero: string | null;
  periode: string;
  date_facture: string;
  montant_total: number;
  statut: string;
  type: string;
  alertes: string[];
  email_envoye_le: string | null;
  clients: { nom: string } | null;
}

interface Execution {
  id: string;
  periode: string;
  declencheur: string;
  demarre_le: string;
  statut: string;
  nb_factures: number;
  erreurs: Array<{ client?: string; message: string }>;
}

const STATUTS: Record<string, { libelle: string; classe: string }> = {
  brouillon: { libelle: "Brouillon", classe: "bg-amber-100 text-amber-800" },
  emise: { libelle: "Émise", classe: "bg-blue-100 text-blue-800" },
  payee: { libelle: "Payée", classe: "bg-green-100 text-green-800" },
  annulee: { libelle: "Annulée", classe: "bg-gray-200 text-gray-700" },
};

function moisCourantMoinsUn(): string {
  return moisPrecedent().slice(0, 7);
}

export default function FacturationPage() {
  const [factures, setFactures] = useState<LigneListe[]>([]);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [clients, setClients] = useState<Array<{ id: string; nom: string }>>([]);
  const [filtreMois, setFiltreMois] = useState("");
  const [filtreClient, setFiltreClient] = useState("");
  const [filtreStatut, setFiltreStatut] = useState("");
  const [moisGeneration, setMoisGeneration] = useState(moisCourantMoinsUn());
  const [chargement, setChargement] = useState(true);
  const [generation, setGeneration] = useState(false);
  const [resultat, setResultat] = useState<ResultatGeneration | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [duplicata, setDuplicata] = useState({ client_id: "", periode: moisCourantMoinsUn(), numero: "", date_facture: "" });
  const [duplicataEnCours, setDuplicataEnCours] = useState(false);
  const [duplicataErreur, setDuplicataErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    const sb = createClient();
    let requete = sb.from("factures")
      .select("id, numero, periode, date_facture, montant_total, statut, type, alertes, email_envoye_le, clients(nom)")
      .order("periode", { ascending: false }).order("numero", { ascending: false, nullsFirst: true }).limit(300);
    if (filtreMois) requete = requete.eq("periode", `${filtreMois}-01`);
    if (filtreClient) requete = requete.eq("client_id", filtreClient);
    if (filtreStatut) requete = requete.eq("statut", filtreStatut);
    const [f, e, c] = await Promise.all([
      requete,
      sb.from("facturation_executions").select("id, periode, declencheur, demarre_le, statut, nb_factures, erreurs").order("demarre_le", { ascending: false }).limit(8),
      sb.from("clients").select("id, nom").order("nom"),
    ]);
    if (f.error) setErreur(`Factures illisibles : ${f.error.message}`);
    setFactures(((f.data ?? []) as unknown as LigneListe[]).map((l) => ({ ...l, montant_total: Number(l.montant_total) })));
    setExecutions((e.data ?? []) as Execution[]);
    setClients((c.data ?? []) as Array<{ id: string; nom: string }>);
    setChargement(false);
  }, [filtreMois, filtreClient, filtreStatut]);

  useEffect(() => {
    // Chargement au montage et à chaque changement de filtre.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void charger();
  }, [charger]);

  async function generer() {
    setGeneration(true);
    setErreur(null);
    setResultat(null);
    const reponse = await fetch("/api/factures/generer", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ periode: moisGeneration }),
    });
    const corps = await reponse.json().catch(() => null);
    if (!reponse.ok) setErreur(corps?.error ?? `Génération impossible (${reponse.status}).`);
    else setResultat(corps as ResultatGeneration);
    setGeneration(false);
    await charger();
  }

  async function telechargerDuplicata() {
    setDuplicataEnCours(true);
    setDuplicataErreur(null);
    const reponse = await fetch("/api/factures/duplicata", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(duplicata),
    });
    if (!reponse.ok) {
      const corps = await reponse.json().catch(() => null);
      setDuplicataErreur(corps?.error ?? `Duplicata impossible (${reponse.status}).`);
    } else {
      const url = URL.createObjectURL(await reponse.blob());
      const lien = document.createElement("a");
      lien.href = url;
      lien.download = `facture_${duplicata.numero.replace(/[^\w-]+/g, "_")}_duplicata.pdf`;
      lien.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    setDuplicataEnCours(false);
  }

  return (
    <div className="space-y-8 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Facturation</h1>
          <p className="mt-2 text-gray-600">Brouillons générés chaque 1er du mois, à revoir puis valider.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/facturation/clients" className="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 px-4 text-sm font-medium hover:bg-gray-50">Clients et dossiers</Link>
          <Link href="/admin/facturation/parametres" className="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 px-4 text-sm font-medium hover:bg-gray-50">Paramètres</Link>
        </div>
      </div>

      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="font-semibold">Générer maintenant</h2>
        <p className="mt-1 text-sm text-gray-600">
          Crée les brouillons du mois choisi pour chaque client actif. Sans effet sur un client dont la facture du mois existe déjà.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="block text-gray-700">Mois</span>
            <input type="month" value={moisGeneration} onChange={(e) => setMoisGeneration(e.target.value)} className="mt-1 min-h-[44px] rounded-lg border border-gray-300 px-3" />
          </label>
          <Button onClick={generer} loading={generation} disabled={!moisGeneration}>Générer les brouillons</Button>
        </div>
        {resultat && (
          <div className="mt-4 space-y-2 rounded-lg bg-gray-50 p-3 text-sm">
            <p>
              <strong>{libellePeriode(resultat.periode)}</strong> : {resultat.creees.length} brouillon(s) créé(s)
              {resultat.existantes.length > 0 && `, ${resultat.existantes.length} déjà existant(s)`}.
            </p>
            {resultat.creees.map((c) => (
              <p key={c.facture_id}>
                <Link className="text-blue-700 underline" href={`/admin/facturation/${c.facture_id}`}>{c.client}</Link>
                {" "}— CHF {formatMontant(c.total)}, {c.lignes} position(s){c.alertes.length > 0 && " — ⚠ à vérifier"}
              </p>
            ))}
            {resultat.sansClient.length > 0 && (
              <p className="text-amber-800">
                Dossiers avec visites mais sans client, non facturés : {resultat.sansClient.map((s) => `${s.libelle} (${s.visites})`).join(", ")}.
              </p>
            )}
            {resultat.erreurs.map((e, i) => <p key={i} className="text-red-700">{e.client} : {e.message}</p>)}
          </div>
        )}
        {erreur && <p className="mt-3 text-sm text-red-700">{erreur}</p>}
      </section>

      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="font-semibold">Duplicata d&apos;un mois facturé sur papier</h2>
        <p className="mt-1 text-sm text-gray-600">
          Pour un mois antérieur à la date de début de facturation : la facture est reconstituée depuis les visites du mois,
          marquée DUPLICATA, avec le numéro de la facture papier. Rien n&apos;est enregistré ni numéroté, et le PDF n&apos;a pas de QR.
          Pour une facture émise par l&apos;application, utilisez le bouton « Duplicata » sur la facture.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="block text-gray-700">Client</span>
            <select value={duplicata.client_id} onChange={(e) => setDuplicata((d) => ({ ...d, client_id: e.target.value }))} className="mt-1 min-h-[44px] rounded-lg border border-gray-300 px-3">
              <option value="">Choisir…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="block text-gray-700">Mois</span>
            <input type="month" value={duplicata.periode} onChange={(e) => setDuplicata((d) => ({ ...d, periode: e.target.value }))} className="mt-1 min-h-[44px] rounded-lg border border-gray-300 px-3" />
          </label>
          <label className="text-sm">
            <span className="block text-gray-700">N° de la facture papier</span>
            <input type="text" maxLength={30} value={duplicata.numero} onChange={(e) => setDuplicata((d) => ({ ...d, numero: e.target.value }))} placeholder="RE-00060" className="mt-1 min-h-[44px] w-36 rounded-lg border border-gray-300 px-3" />
          </label>
          <label className="text-sm">
            <span className="block text-gray-700">Date de la facture <span className="text-gray-500">(facultatif)</span></span>
            <input type="date" value={duplicata.date_facture} onChange={(e) => setDuplicata((d) => ({ ...d, date_facture: e.target.value }))} className="mt-1 min-h-[44px] rounded-lg border border-gray-300 px-3" />
          </label>
          <Button variant="secondary" onClick={telechargerDuplicata} loading={duplicataEnCours}
            disabled={!duplicata.client_id || !duplicata.periode || !duplicata.numero.trim()}>Télécharger le duplicata</Button>
        </div>
        <p className="mt-2 text-xs text-gray-500">Sans date, celle du dernier jour du mois est reprise.</p>
        {duplicataErreur && <p className="mt-3 text-sm text-red-700">{duplicataErreur}</p>}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap gap-3">
          <input type="month" aria-label="Filtrer par mois" value={filtreMois} onChange={(e) => setFiltreMois(e.target.value)} className="min-h-[44px] rounded-lg border border-gray-300 px-3" />
          <select aria-label="Filtrer par client" value={filtreClient} onChange={(e) => setFiltreClient(e.target.value)} className="min-h-[44px] rounded-lg border border-gray-300 px-3">
            <option value="">Tous les clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
          <select aria-label="Filtrer par statut" value={filtreStatut} onChange={(e) => setFiltreStatut(e.target.value)} className="min-h-[44px] rounded-lg border border-gray-300 px-3">
            <option value="">Tous les statuts</option>
            {Object.entries(STATUTS).map(([v, s]) => <option key={v} value={v}>{s.libelle}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-3 py-2">N°</th><th className="px-3 py-2">Client</th><th className="px-3 py-2">Mois</th>
                <th className="px-3 py-2">Date</th><th className="px-3 py-2 text-right">Montant CHF</th><th className="px-3 py-2">Statut</th><th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {chargement && <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">Chargement…</td></tr>}
              {!chargement && factures.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">Aucune facture.</td></tr>}
              {factures.map((f) => {
                const s = STATUTS[f.statut] ?? STATUTS.brouillon;
                return (
                  <tr key={f.id} className="border-t border-gray-100">
                    <td className="px-3 py-2 font-mono">{f.numero ?? "—"}{f.type === "note_credit" && " (note de crédit)"}</td>
                    <td className="px-3 py-2">{f.clients?.nom ?? "—"}</td>
                    <td className="px-3 py-2">{libellePeriode(f.periode)}</td>
                    <td className="px-3 py-2">{formatDate(f.date_facture)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatMontant(f.montant_total)}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded px-2 py-0.5 text-xs font-medium ${s.classe}`}>{s.libelle}</span>
                      {f.alertes?.length > 0 && f.statut === "brouillon" && <span className="ml-1 text-amber-700" title={f.alertes.join("\n")}>⚠</span>}
                      {f.email_envoye_le && <span className="ml-1 text-xs text-gray-500">envoyée</span>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link href={`/admin/facturation/${f.id}`} className="inline-flex min-h-[44px] items-center text-blue-700 underline">
                        {f.statut === "brouillon" ? "Revoir" : "Ouvrir"}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Dernières exécutions</h2>
        {executions.length === 0 ? <p className="text-sm text-gray-500">Aucune exécution.</p> : (
          <ul className="space-y-1 text-sm">
            {executions.map((e) => (
              <li key={e.id}>
                {new Date(e.demarre_le).toLocaleString("fr-CH", { timeZone: "Europe/Zurich" })} — {e.declencheur} — {libellePeriode(e.periode)} —{" "}
                <span className={e.statut === "succes" ? "text-green-700" : e.statut === "en_cours" ? "text-gray-600" : "text-red-700"}>{e.statut}</span>
                {" "}({e.nb_factures} brouillon(s)){e.erreurs?.length > 0 && ` — ${e.erreurs.map((x) => x.message).join(" ; ")}`}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
