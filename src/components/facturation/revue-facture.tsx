"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cleSource, composer, surchargesDepuisBrouillon, type SurchargeLigne } from "@/lib/facturation/service";
import { aujourdhuiZurich, formatDate, formatMontant, libellePeriode } from "@/lib/facturation/format";
import type { FactureChargee } from "@/lib/facturation/donnees";
import type { ChantierFacturation, LigneBrouillon } from "@/lib/facturation/types";

const STATUTS: Record<string, string> = { brouillon: "Brouillon", emise: "Émise", payee: "Payée", annulee: "Annulée" };
const champ = "min-h-[44px] w-full rounded border border-gray-300 px-2";

async function lireErreur(reponse: Response): Promise<string> {
  const corps = await reponse.json().catch(() => null);
  return corps?.error ?? `Échec (${reponse.status}).`;
}

export function RevueFacture({ facture, chantiers }: { facture: FactureChargee; chantiers: ChantierFacturation[] }) {
  const router = useRouter();
  const brouillon = facture.statut === "brouillon";
  const initial = useMemo(() => surchargesDepuisBrouillon(facture.lignes, facture.sources), [facture]);
  const [sources, setSources] = useState(facture.sources);
  const [surcharges, setSurcharges] = useState<Map<string, SurchargeLigne>>(initial.surcharges);
  const [manuelles, setManuelles] = useState<LigneBrouillon[]>(initial.manuelles);
  const [dateFacture, setDateFacture] = useState(facture.date_facture);
  const [modifie, setModifie] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [apercu, setApercu] = useState<string | null>(null);
  const [envoyer, setEnvoyer] = useState(false);
  const [destinataire, setDestinataire] = useState(facture.email_destinataire ?? facture.client.email_facturation);
  const [datePaiement, setDatePaiement] = useState(aujourdhuiZurich());

  const composition = useMemo(
    () => composer({ client: facture.client, chantiers, sources, surcharges, manuelles }),
    [facture.client, chantiers, sources, surcharges, manuelles],
  );
  // Clé de regroupement de chaque position calculée (les manuelles n'en ont pas).
  const cleParPosition = useMemo(() => {
    const m = new Map<number, string>();
    for (const s of composition.sources) if (s.ligne != null) m.set(s.ligne, cleSource(s));
    return m;
  }, [composition.sources]);
  const nbCalculees = composition.lignes.length - manuelles.length;
  const lignesAffichees = brouillon ? composition.lignes : facture.lignes;
  const total = brouillon ? composition.total : facture.montant_total;

  // Aperçu par URL blob : X-Frame-Options interdit d'encadrer la route elle-même.
  useEffect(() => {
    let url: string | null = null;
    let annule = false;
    void (async () => {
      const reponse = await fetch(`/api/factures/${facture.id}/pdf`, { cache: "no-store" });
      if (!reponse.ok) {
        if (!annule) setMessage({ ok: false, texte: `Aperçu indisponible : ${await lireErreur(reponse)}` });
        return;
      }
      url = URL.createObjectURL(await reponse.blob());
      if (!annule) setApercu(url);
    })();
    return () => {
      annule = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [facture.id, facture.revision, facture.statut]);

  function modifierLigne(index: number, valeurs: Partial<LigneBrouillon>) {
    setModifie(true);
    if (index >= nbCalculees) {
      setManuelles((m) => m.map((l, i) => (i === index - nbCalculees ? { ...l, ...valeurs } : l)));
      return;
    }
    const cle = cleParPosition.get(index + 1);
    if (!cle) return;
    setSurcharges((s) => new Map(s).set(cle, { ...s.get(cle), ...valeurs }));
  }

  function basculerSource(id: string) {
    setModifie(true);
    const source = sources.find((s) => s.id === id);
    if (!source) return;
    // La position concernée recalcule ses dates et sa quantité ; description et prix restent.
    const cle = cleSource(source);
    setSurcharges((s) => {
      const suivante = new Map(s);
      const actuelle = suivante.get(cle);
      if (actuelle) suivante.set(cle, { description: actuelle.description, prix_unitaire: actuelle.prix_unitaire });
      return suivante;
    });
    setSources((liste) => liste.map((s) => (s.id === id ? { ...s, exclue: !s.exclue } : s)));
  }

  function ajouterPosition() {
    setModifie(true);
    setManuelles((m) => [...m, {
      chantier_id: null, ligne_dates: "", description: "Nouvelle position", quantite: 1,
      unite: facture.client.mode === "horaire" ? "h" : "forfait", prix_unitaire: facture.client.tarif_unitaire, montant: 0, manuelle: true,
    }]);
  }

  async function action(nom: string, appel: () => Promise<Response>, succes: string, apres?: () => void) {
    setOccupe(nom);
    setMessage(null);
    try {
      const reponse = await appel();
      if (!reponse.ok) {
        setMessage({ ok: false, texte: await lireErreur(reponse) });
        return;
      }
      const corps = await reponse.json().catch(() => ({}));
      const avertissements: string[] = [...(corps.avertissements ?? []), ...(corps.avertissement ? [corps.avertissement] : [])];
      setMessage({ ok: avertissements.length === 0, texte: [succes, ...avertissements].join(" ") });
      setModifie(false);
      if (apres) apres(); else router.refresh();
    } finally {
      setOccupe(null);
    }
  }

  const json = (methode: string, corps: unknown) => ({ method: methode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

  const enregistrer = () => action("enregistrer", () => fetch(`/api/factures/${facture.id}`, json("PATCH", {
    revision: facture.revision, date_facture: dateFacture, lignes: composition.lignes,
    sources: composition.sources.map(({ visite_id, prestation_id, chantier_id, date_source, duree_minutes, exclue, tardive, ligne }) =>
      ({ visite_id, prestation_id, chantier_id, date_source, duree_minutes, exclue, tardive, ligne })),
  })), "Brouillon enregistré.");

  const emettre = () => {
    if (!window.confirm(`Valider la facture de ${facture.client.nom} pour CHF ${formatMontant(total)} ?\n\nElle reçoit un numéro définitif et ne pourra plus être modifiée.${envoyer ? `\nElle sera envoyée à ${facture.client.email_facturation}.` : ""}`)) return;
    void action("emettre", () => fetch(`/api/factures/${facture.id}/emettre`, json("POST", { revision: facture.revision, envoyer })), "Facture émise.");
  };

  const supprimer = () => {
    if (!window.confirm("Supprimer ce brouillon ? Ses visites redeviendront facturables à la prochaine génération.")) return;
    void action("supprimer", () => fetch(`/api/factures/${facture.id}?revision=${facture.revision}`, { method: "DELETE" }), "Brouillon supprimé.",
      () => router.push("/admin/facturation"));
  };

  const annuler = () => {
    const motif = window.prompt("Motif de l'annulation (obligatoire). Le numéro reste attribué et la facture est conservée.");
    if (!motif || motif.trim().length < 3) return;
    void action("annuler", () => fetch(`/api/factures/${facture.id}/statut`, json("POST", { action: "annuler", motif: motif.trim() })), "Facture annulée.");
  };

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/facturation" className="text-sm text-blue-700 underline">← Toutes les factures</Link>
          <h1 className="mt-2 text-2xl font-bold">
            {facture.numero ? `Facture ${facture.numero}` : "Brouillon de facture"} — {facture.client.nom}
          </h1>
          <p className="text-gray-600">
            {libellePeriode(facture.periode)} · {STATUTS[facture.statut]} · CHF {formatMontant(total)}
            {facture.emise_le && ` · émise le ${formatDate(facture.emise_le.slice(0, 10))}`}
            {facture.payee_le && ` · payée le ${formatDate(facture.payee_le)}`}
            {facture.email_envoye_le && ` · envoyée à ${facture.email_destinataire}`}
          </p>
          {facture.motif_annulation && <p className="text-gray-600">Motif de l&apos;annulation : {facture.motif_annulation}</p>}
        </div>
      </div>

      {facture.alertes.length > 0 && brouillon && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {facture.alertes.map((a, i) => <p key={i}>⚠ {a}</p>)}
        </div>
      )}
      {message && <p className={message.ok ? "text-green-700" : "text-red-700"}>{message.texte}</p>}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          {brouillon && (
            <label className="block max-w-xs text-sm">
              <span className="block text-gray-700">Date de la facture</span>
              <input type="date" value={dateFacture} onChange={(e) => { setDateFacture(e.target.value); setModifie(true); }} className={champ} />
            </label>
          )}

          <section className="space-y-2">
            <h2 className="font-semibold">Positions</h2>
            {lignesAffichees.map((l, i) => (
              <div key={i} className="space-y-2 rounded-lg border border-gray-200 p-3 text-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span>Position {i + 1}{l.manuelle && " (ajoutée à la main)"}</span>
                  <span className="font-medium text-gray-900 tabular-nums">CHF {formatMontant(l.montant)}</span>
                </div>
                {brouillon ? (
                  <>
                    <input aria-label="Dates" value={l.ligne_dates} maxLength={300} onChange={(e) => modifierLigne(i, { ligne_dates: e.target.value })} className={champ} />
                    <textarea aria-label="Description" value={l.description} maxLength={1000} rows={2} onChange={(e) => modifierLigne(i, { description: e.target.value })} className="w-full rounded border border-gray-300 px-2 py-1" />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1">Quantité
                        <input type="number" min={0} step="0.25" value={l.quantite} onChange={(e) => modifierLigne(i, { quantite: Number(e.target.value) })} className="min-h-[44px] w-24 rounded border border-gray-300 px-2" />
                      </label>
                      <span>{l.unite}</span>
                      <label className="flex items-center gap-1">× CHF
                        <input type="number" min={0} step="0.05" value={l.prix_unitaire} onChange={(e) => modifierLigne(i, { prix_unitaire: Number(e.target.value) })} className="min-h-[44px] w-28 rounded border border-gray-300 px-2" />
                      </label>
                      {l.manuelle && (
                        <button type="button" className="ml-auto min-h-[44px] text-red-700 underline"
                          onClick={() => { setModifie(true); setManuelles((m) => m.filter((_, j) => j !== i - nbCalculees)); }}>Retirer</button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <p>{l.ligne_dates}</p>
                    <p className="whitespace-pre-line">{l.description}</p>
                    <p>{l.quantite} {l.unite} × CHF {formatMontant(l.prix_unitaire)}</p>
                  </>
                )}
              </div>
            ))}
            {brouillon && <Button size="sm" variant="secondary" onClick={ajouterPosition}>Ajouter une position</Button>}
            <p className="text-right font-semibold">Total CHF {formatMontant(total)}</p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold">Visites et prestations rattachées</h2>
            <p className="text-sm text-gray-600">Une visite exclue n&apos;est pas facturée et ne sera pas reprise automatiquement.</p>
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
              {sources.map((s) => {
                const c = chantiers.find((x) => x.id === s.chantier_id);
                return (
                  <li key={s.id} className={`flex items-center justify-between gap-3 px-3 py-2 ${s.exclue ? "text-gray-400 line-through" : ""}`}>
                    <span>
                      {formatDate(s.date_source)} — {s.visite_id ? `visite, ${c?.nom ?? "dossier"}` : `prestation : ${s.description ?? ""}`}
                      {s.tardive && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800 no-underline">mois antérieur</span>}
                    </span>
                    {brouillon && (
                      <button type="button" className="min-h-[44px] shrink-0 text-blue-700 underline" onClick={() => basculerSource(s.id)}>
                        {s.exclue ? "Réintégrer" : "Exclure"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {brouillon ? (
            <section className="space-y-3 rounded-lg border border-gray-200 p-4">
              <div className="flex flex-wrap gap-2">
                <Button onClick={enregistrer} loading={occupe === "enregistrer"} disabled={!modifie || occupe !== null}>Enregistrer les retouches</Button>
                <Button variant="danger" onClick={supprimer} loading={occupe === "supprimer"} disabled={occupe !== null}>Supprimer le brouillon</Button>
              </div>
              <label className="flex min-h-[44px] items-center gap-2 text-sm">
                <input type="checkbox" checked={envoyer} disabled={!facture.client.email_facturation} onChange={(e) => setEnvoyer(e.target.checked)} />
                {facture.client.email_facturation ? `Envoyer par e-mail à ${facture.client.email_facturation} après validation` : "Aucune adresse de facturation pour ce client"}
              </label>
              <Button onClick={emettre} loading={occupe === "emettre"} disabled={modifie || occupe !== null || total <= 0}>Valider et émettre la facture</Button>
              {modifie && <p className="text-sm text-amber-800">Enregistrez les retouches avant de valider.</p>}
            </section>
          ) : (
            <section className="space-y-4 rounded-lg border border-gray-200 p-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <a href={`/api/factures/${facture.id}/pdf?telecharger=1`} className="inline-flex min-h-[44px] items-center rounded-lg bg-blue-600 px-4 font-medium text-white">Télécharger le PDF</a>
                {facture.statut !== "annulee" && (
                  <a href={`/api/factures/${facture.id}/pdf?duplicata=1&telecharger=1`} title="Copie marquée DUPLICATA, datée du jour ; l'original reste inchangé."
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 px-4 font-medium hover:bg-gray-50">Duplicata (PDF)</a>
                )}
              </div>
              {facture.statut !== "annulee" && (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex-1"><span className="block text-gray-700">Envoyer à</span>
                    <input type="email" value={destinataire} onChange={(e) => setDestinataire(e.target.value)} className={champ} /></label>
                  <Button variant="secondary" loading={occupe === "envoyer"} disabled={occupe !== null || !destinataire}
                    onClick={() => void action("envoyer", () => fetch(`/api/factures/${facture.id}/envoyer`, json("POST", { destinataire })), "Facture envoyée.")}>
                    {facture.email_envoye_le ? "Renvoyer" : "Envoyer"}
                  </Button>
                </div>
              )}
              {facture.statut === "emise" && (
                <div className="flex flex-wrap items-end gap-2">
                  <label><span className="block text-gray-700">Payée le</span>
                    <input type="date" value={datePaiement} onChange={(e) => setDatePaiement(e.target.value)} className={champ} /></label>
                  <Button variant="secondary" loading={occupe === "payee"} disabled={occupe !== null || !datePaiement}
                    onClick={() => void action("payee", () => fetch(`/api/factures/${facture.id}/statut`, json("POST", { action: "payee", date: datePaiement })), "Paiement enregistré.")}>
                    Marquer payée
                  </Button>
                  <Button variant="danger" loading={occupe === "annuler"} disabled={occupe !== null} onClick={annuler}>Annuler la facture</Button>
                </div>
              )}
              {facture.statut === "payee" && (
                <Button variant="secondary" loading={occupe === "impayee"} disabled={occupe !== null}
                  onClick={() => void action("impayee", () => fetch(`/api/factures/${facture.id}/statut`, json("POST", { action: "impayee" })), "Paiement retiré.")}>
                  Annuler le paiement
                </Button>
              )}
            </section>
          )}
        </div>

        <div className="min-h-[600px] rounded-lg border border-gray-200 bg-gray-50">
          {apercu ? (
            <iframe title="Aperçu de la facture" src={apercu} className="h-[80vh] w-full rounded-lg" />
          ) : (
            <p className="p-6 text-sm text-gray-500">Préparation de l&apos;aperçu…</p>
          )}
          {brouillon && modifie && <p className="p-2 text-xs text-gray-500">L&apos;aperçu reflète la dernière version enregistrée.</p>}
        </div>
      </div>
    </div>
  );
}
