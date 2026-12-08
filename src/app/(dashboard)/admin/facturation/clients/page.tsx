"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { formatCamac, formatDate, formatMontant } from "@/lib/facturation/format";
import { COLONNES_CLIENT } from "@/lib/facturation/donnees";
import type { ClientFacturation } from "@/lib/facturation/types";

interface Dossier {
  id: string;
  nom: string | null;
  numero_camac: string | null;
  client_id: string | null;
  tarif_facture: number | null;
  libelle_facture: string | null;
  archived: boolean | null;
}

interface Prestation {
  id: string;
  client_id: string;
  chantier_id: string | null;
  date_prestation: string;
  description: string;
  duree_minutes: number | null;
  quantite: number | null;
}

const CLIENT_VIDE: Omit<ClientFacturation, "id"> = {
  nom: "", case_postale: "", rue: "", npa: "", localite: "", pays: "Suisse", email_facturation: "",
  mode: "forfait_par_visite", tarif_unitaire: 0, arrondi_minutes: 15, duree_visite_minutes: 60, actif: true,
};

const champ = "mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3";

export default function ClientsFacturationPage() {
  const [clients, setClients] = useState<ClientFacturation[]>([]);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [prestations, setPrestations] = useState<Prestation[]>([]);
  const [edition, setEdition] = useState<(Omit<ClientFacturation, "id"> & { id?: string }) | null>(null);
  const [prestationForm, setPrestationForm] = useState({ client_id: "", chantier_id: "", date_prestation: "", description: "", duree_minutes: "", quantite: "" });
  const [archivesVisibles, setArchivesVisibles] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    const sb = createClient();
    const [c, d, p] = await Promise.all([
      sb.from("clients").select(COLONNES_CLIENT).order("nom"),
      sb.from("chantiers").select("id, nom, numero_camac, client_id, tarif_facture, libelle_facture, archived").order("nom"),
      sb.from("prestations").select("id, client_id, chantier_id, date_prestation, description, duree_minutes, quantite").order("date_prestation", { ascending: false }).limit(200),
    ]);
    const erreur = c.error ?? d.error ?? p.error;
    if (erreur) setMessage({ ok: false, texte: `Lecture impossible : ${erreur.message}` });
    setClients(((c.data ?? []) as unknown as ClientFacturation[]).map((x) => ({ ...x, tarif_unitaire: Number(x.tarif_unitaire) })));
    setDossiers(((d.data ?? []) as Dossier[]).map((x) => ({ ...x, tarif_facture: x.tarif_facture == null ? null : Number(x.tarif_facture) })));
    setPrestations((p.data ?? []) as Prestation[]);
  }, []);

  useEffect(() => {
    // Chargement au montage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void charger();
  }, [charger]);

  /** Toute écriture refusée par la RLS renvoie un tableau vide sans erreur. */
  function verifier(resultat: { error: { message: string } | null; data: unknown[] | null }, succes: string): boolean {
    if (resultat.error || !resultat.data?.length) {
      setMessage({ ok: false, texte: resultat.error?.message ?? "Écriture refusée (droits ou second facteur)." });
      return false;
    }
    setMessage({ ok: true, texte: succes });
    return true;
  }

  async function enregistrerClient(e: React.FormEvent) {
    e.preventDefault();
    if (!edition) return;
    setOccupe(true);
    const sb = createClient();
    const { id, ...valeurs } = edition;
    const donnees = { ...valeurs, nom: valeurs.nom.trim(), updated_at: new Date().toISOString() };
    const r = id
      ? await sb.from("clients").update(donnees).eq("id", id).select("id")
      : await sb.from("clients").insert(donnees).select("id");
    if (verifier(r, id ? "Client modifié." : "Client créé.")) setEdition(null);
    setOccupe(false);
    await charger();
  }

  async function modifierDossier(dossier: Dossier, valeurs: Partial<Dossier>) {
    const sb = createClient();
    const r = await sb.from("chantiers").update(valeurs).eq("id", dossier.id).select("id");
    verifier(r, `Dossier « ${dossier.nom ?? formatCamac(dossier.numero_camac)} » mis à jour.`);
    await charger();
  }

  async function ajouterPrestation(e: React.FormEvent) {
    e.preventDefault();
    const f = prestationForm;
    if (!f.client_id || !f.date_prestation || !f.description.trim()) return;
    setOccupe(true);
    const sb = createClient();
    const r = await sb.from("prestations").insert({
      client_id: f.client_id, chantier_id: f.chantier_id || null, date_prestation: f.date_prestation, description: f.description.trim(),
      duree_minutes: f.duree_minutes ? Number(f.duree_minutes) : null, quantite: f.quantite ? Number(f.quantite) : null,
    }).select("id");
    if (verifier(r, "Prestation ajoutée : elle figurera sur la prochaine facture du client.")) {
      setPrestationForm({ ...f, date_prestation: "", description: "", duree_minutes: "", quantite: "" });
    }
    setOccupe(false);
    await charger();
  }

  async function supprimerPrestation(p: Prestation) {
    if (!window.confirm(`Supprimer la prestation du ${formatDate(p.date_prestation)} ?`)) return;
    const sb = createClient();
    const r = await sb.from("prestations").delete().eq("id", p.id).select("id");
    verifier(r, "Prestation supprimée.");
    await charger();
  }

  const nomClient = new Map(clients.map((c) => [c.id, c.nom]));
  const dossiersVisibles = dossiers.filter((d) => archivesVisibles || !d.archived || d.client_id);

  return (
    <div className="space-y-10 p-4 md:p-8">
      <div>
        <h1 className="text-3xl font-bold">Clients et dossiers</h1>
        <p className="mt-2 text-gray-600">Un client reçoit une facture par mois. Ses dossiers y figurent une position chacun.</p>
        {message && <p className={`mt-3 ${message.ok ? "text-green-700" : "text-red-700"}`}>{message.texte}</p>}
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Clients</h2>
          <Button size="sm" onClick={() => setEdition({ ...CLIENT_VIDE })}>Nouveau client</Button>
        </div>
        {edition && (
          <form onSubmit={enregistrerClient} className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="text-sm md:col-span-2"><span className="block text-gray-700">Nom (destinataire)</span>
                <input required maxLength={70} value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} className={champ} /></label>
              <label className="text-sm"><span className="block text-gray-700">Case postale</span>
                <input maxLength={70} value={edition.case_postale} onChange={(e) => setEdition({ ...edition, case_postale: e.target.value })} className={champ} /></label>
              <label className="text-sm md:col-span-2"><span className="block text-gray-700">Rue et numéro</span>
                <input maxLength={70} value={edition.rue} onChange={(e) => setEdition({ ...edition, rue: e.target.value })} className={champ} /></label>
              <label className="text-sm"><span className="block text-gray-700">NPA</span>
                <input maxLength={16} value={edition.npa} onChange={(e) => setEdition({ ...edition, npa: e.target.value })} className={champ} /></label>
              <label className="text-sm"><span className="block text-gray-700">Localité</span>
                <input maxLength={35} value={edition.localite} onChange={(e) => setEdition({ ...edition, localite: e.target.value })} className={champ} /></label>
              <label className="text-sm"><span className="block text-gray-700">Pays</span>
                <input maxLength={40} value={edition.pays} onChange={(e) => setEdition({ ...edition, pays: e.target.value })} className={champ} /></label>
              <label className="text-sm"><span className="block text-gray-700">E-mail de facturation</span>
                <input type="email" maxLength={254} value={edition.email_facturation} onChange={(e) => setEdition({ ...edition, email_facturation: e.target.value })} className={champ} /></label>
              <label className="text-sm"><span className="block text-gray-700">Mode</span>
                <select value={edition.mode} onChange={(e) => setEdition({ ...edition, mode: e.target.value as ClientFacturation["mode"] })} className={champ}>
                  <option value="forfait_par_visite">Forfait par visite</option>
                  <option value="horaire">Horaire</option>
                </select></label>
              <label className="text-sm"><span className="block text-gray-700">{edition.mode === "horaire" ? "Tarif horaire (CHF)" : "Forfait par visite (CHF)"}</span>
                <input type="number" min={0} step="0.05" value={edition.tarif_unitaire} onChange={(e) => setEdition({ ...edition, tarif_unitaire: Number(e.target.value) })} className={champ} /></label>
              {edition.mode === "horaire" && (
                <>
                  <label className="text-sm"><span className="block text-gray-700">Arrondi (minutes, au-dessus)</span>
                    <select value={edition.arrondi_minutes} onChange={(e) => setEdition({ ...edition, arrondi_minutes: Number(e.target.value) })} className={champ}>
                      {[1, 5, 6, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select></label>
                  <label className="text-sm"><span className="block text-gray-700">Durée d&apos;une visite sans durée (min)</span>
                    <input type="number" min={1} max={1440} value={edition.duree_visite_minutes} onChange={(e) => setEdition({ ...edition, duree_visite_minutes: Number(e.target.value) })} className={champ} /></label>
                </>
              )}
            </div>
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              <input type="checkbox" checked={edition.actif} onChange={(e) => setEdition({ ...edition, actif: e.target.checked })} />
              Facturation active (un client inactif n&apos;est pas facturé)
            </label>
            <div className="flex gap-2">
              <Button type="submit" size="sm" loading={occupe}>Enregistrer</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setEdition(null)}>Annuler</Button>
            </div>
          </form>
        )}
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr><th className="px-3 py-2">Client</th><th className="px-3 py-2">Adresse</th><th className="px-3 py-2">Mode</th><th className="px-3 py-2 text-right">Tarif CHF</th><th className="px-3 py-2">Dossiers</th><th className="px-3 py-2" /></tr>
            </thead>
            <tbody>
              {clients.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">Aucun client.</td></tr>}
              {clients.map((c) => (
                <tr key={c.id} className={`border-t border-gray-100 ${c.actif ? "" : "text-gray-400"}`}>
                  <td className="px-3 py-2 font-medium">{c.nom}{!c.actif && " (inactif)"}</td>
                  <td className="px-3 py-2">{[c.case_postale, c.rue, `${c.npa} ${c.localite}`.trim()].filter(Boolean).join(", ")}</td>
                  <td className="px-3 py-2">{c.mode === "horaire" ? `Horaire (arrondi ${c.arrondi_minutes} min)` : "Forfait par visite"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMontant(c.tarif_unitaire)}</td>
                  <td className="px-3 py-2">{dossiers.filter((d) => d.client_id === c.id).length}</td>
                  <td className="px-3 py-2 text-right">
                    <button type="button" className="min-h-[44px] text-blue-700 underline" onClick={() => setEdition({ ...c })}>Modifier</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">Dossiers</h2>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input type="checkbox" checked={archivesVisibles} onChange={(e) => setArchivesVisibles(e.target.checked)} />
            Afficher les dossiers archivés
          </label>
        </div>
        <p className="text-sm text-gray-600">
          Tarif et libellé sont facultatifs : sans eux, le tarif du client et « CAMAC n° - nom du dossier » s&apos;appliquent.
        </p>
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr><th className="px-3 py-2">Dossier</th><th className="px-3 py-2">CAMAC</th><th className="px-3 py-2">Client facturé</th><th className="px-3 py-2">Tarif propre (CHF)</th><th className="px-3 py-2">Libellé de facture</th></tr>
            </thead>
            <tbody>
              {dossiersVisibles.map((d) => (
                <tr key={d.id} className="border-t border-gray-100 align-top">
                  <td className="px-3 py-2">{d.nom ?? "—"}{d.archived && <span className="ml-1 text-xs text-gray-500">(archivé)</span>}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{formatCamac(d.numero_camac) || "—"}</td>
                  <td className="px-3 py-2">
                    <select aria-label={`Client du dossier ${d.nom ?? ""}`} value={d.client_id ?? ""} onChange={(e) => void modifierDossier(d, { client_id: e.target.value || null })} className="min-h-[44px] rounded-lg border border-gray-300 px-2">
                      <option value="">— Non facturé —</option>
                      {clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input key={`t-${d.id}-${d.tarif_facture}`} type="number" min={0} step="0.05" defaultValue={d.tarif_facture ?? ""} placeholder="du client"
                      aria-label={`Tarif du dossier ${d.nom ?? ""}`}
                      onBlur={(e) => {
                        const v = e.target.value === "" ? null : Number(e.target.value);
                        if (v !== d.tarif_facture) void modifierDossier(d, { tarif_facture: v });
                      }}
                      className="min-h-[44px] w-28 rounded-lg border border-gray-300 px-2" />
                  </td>
                  <td className="px-3 py-2">
                    <input key={`l-${d.id}-${d.libelle_facture}`} defaultValue={d.libelle_facture ?? ""} maxLength={300} placeholder="automatique"
                      aria-label={`Libellé du dossier ${d.nom ?? ""}`}
                      onBlur={(e) => {
                        const v = e.target.value.trim() || null;
                        if (v !== d.libelle_facture) void modifierDossier(d, { libelle_facture: v });
                      }}
                      className="min-h-[44px] w-full min-w-[220px] rounded-lg border border-gray-300 px-2" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Prestations hors visite</h2>
        <p className="text-sm text-gray-600">Séance, rapport, déplacement… Une prestation devient une position de la facture du mois correspondant.</p>
        <form onSubmit={ajouterPrestation} className="grid gap-3 rounded-lg border border-gray-200 p-4 md:grid-cols-3">
          <label className="text-sm"><span className="block text-gray-700">Client</span>
            <select required value={prestationForm.client_id} onChange={(e) => setPrestationForm({ ...prestationForm, client_id: e.target.value, chantier_id: "" })} className={champ}>
              <option value="">Choisir…</option>
              {clients.filter((c) => c.actif).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select></label>
          <label className="text-sm"><span className="block text-gray-700">Dossier (facultatif)</span>
            <select value={prestationForm.chantier_id} onChange={(e) => setPrestationForm({ ...prestationForm, chantier_id: e.target.value })} className={champ}>
              <option value="">Aucun</option>
              {dossiers.filter((d) => d.client_id === prestationForm.client_id).map((d) => <option key={d.id} value={d.id}>{d.nom}</option>)}
            </select></label>
          <label className="text-sm"><span className="block text-gray-700">Date</span>
            <input required type="date" value={prestationForm.date_prestation} onChange={(e) => setPrestationForm({ ...prestationForm, date_prestation: e.target.value })} className={champ} /></label>
          <label className="text-sm md:col-span-3"><span className="block text-gray-700">Description</span>
            <input required maxLength={600} value={prestationForm.description} onChange={(e) => setPrestationForm({ ...prestationForm, description: e.target.value })} className={champ} /></label>
          <label className="text-sm"><span className="block text-gray-700">Durée (minutes, mode horaire)</span>
            <input type="number" min={1} max={6000} value={prestationForm.duree_minutes} onChange={(e) => setPrestationForm({ ...prestationForm, duree_minutes: e.target.value })} className={champ} /></label>
          <label className="text-sm"><span className="block text-gray-700">Quantité imposée (facultatif)</span>
            <input type="number" min={0.01} step="0.01" value={prestationForm.quantite} onChange={(e) => setPrestationForm({ ...prestationForm, quantite: e.target.value })} className={champ} /></label>
          <div className="flex items-end"><Button type="submit" size="sm" loading={occupe}>Ajouter</Button></div>
        </form>
        {prestations.length > 0 && (
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
            {prestations.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>{formatDate(p.date_prestation)} — {nomClient.get(p.client_id) ?? "?"} — {p.description}
                  {p.duree_minutes != null && ` (${p.duree_minutes} min)`}{p.quantite != null && ` (quantité ${p.quantite})`}</span>
                <button type="button" className="min-h-[44px] text-red-700 underline" onClick={() => void supprimerPrestation(p)}>Supprimer</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
