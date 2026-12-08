"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { PARAMETRES_VIDES, type ParametresFacturation } from "@/lib/facturation/donnees";

type Champ = { cle: keyof ParametresFacturation; libelle: string; aide?: string; max?: number };

const GROUPES: Array<{ titre: string; aide?: string; champs: Champ[] }> = [
  {
    titre: "Émetteur",
    aide: "Apparaît en tête de facture et dans le bloc expéditeur.",
    champs: [
      { cle: "emetteur_nom", libelle: "Nom", max: 120 },
      { cle: "sous_titre", libelle: "Sous-titre (activité)", max: 300 },
      { cle: "rue", libelle: "Rue et numéro", max: 120 },
      { cle: "npa", libelle: "NPA", max: 16 },
      { cle: "localite", libelle: "Localité", max: 80 },
      { cle: "email", libelle: "E-mail (aussi adresse de réponse des envois)", max: 254 },
      { cle: "telephone", libelle: "Téléphone", max: 40 },
      { cle: "mobile", libelle: "Mobile", max: 40 },
      { cle: "signataire", libelle: "Signataire", max: 120 },
    ],
  },
  {
    titre: "Banque (pied de page et QR-facture)",
    champs: [
      { cle: "banque", libelle: "Banque", max: 120 },
      { cle: "titulaire_compte", libelle: "Titulaire du compte", max: 120 },
      { cle: "bic", libelle: "BIC", max: 11 },
      { cle: "iban", libelle: "IBAN", aide: "IBAN suisse classique (pas un QR-IBAN). Les espaces sont retirés.", max: 42 },
    ],
  },
  {
    titre: "Créancier de la QR-facture",
    aide: "Limites de la norme suisse : 70 caractères (35 pour la localité).",
    champs: [
      { cle: "creancier_nom", libelle: "Nom", max: 70 },
      { cle: "creancier_rue", libelle: "Rue et numéro", max: 70 },
      { cle: "creancier_npa", libelle: "NPA", max: 16 },
      { cle: "creancier_localite", libelle: "Localité", max: 35 },
    ],
  },
];

export default function ParametresFacturationPage() {
  const [form, setForm] = useState<ParametresFacturation | null>(null);
  const [numeroMin, setNumeroMin] = useState(1);
  const [enregistrement, setEnregistrement] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  useEffect(() => {
    async function charger() {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      const { data: profil } = user ? await sb.from("profiles").select("entreprise_id").eq("id", user.id).single() : { data: null };
      if (!profil?.entreprise_id) {
        setMessage({ ok: false, texte: "Aucune entreprise rattachée à ce compte." });
        return;
      }
      const { data, error } = await sb.from("facturation_parametres").select("*").eq("entreprise_id", profil.entreprise_id).maybeSingle();
      if (error) setMessage({ ok: false, texte: `Paramètres illisibles : ${error.message}` });
      // Premier réglage : l'historique antérieur au mois courant a été facturé
      // hors de l'application. Sans date, la première génération le reprendrait
      // en entier comme prestations tardives.
      const maintenant = new Date();
      const debutDuMois = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}-01`;
      const valeurs = {
        ...PARAMETRES_VIDES,
        ...(data ?? { facturer_depuis: debutDuMois }),
        entreprise_id: profil.entreprise_id,
      } as ParametresFacturation;
      setForm(valeurs);
      setNumeroMin(valeurs.prochain_numero);
    }
    void charger();
  }, []);

  function modifier<K extends keyof ParametresFacturation>(cle: K, valeur: ParametresFacturation[K]) {
    setForm((f) => (f ? { ...f, [cle]: valeur } : f));
  }

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setEnregistrement(true);
    setMessage(null);
    const valeurs = { ...form, iban: form.iban.replace(/\s+/g, "").toUpperCase(), bic: form.bic.replace(/\s+/g, "").toUpperCase(), updated_at: new Date().toISOString() };
    const sb = createClient();
    const { data, error } = await sb.from("facturation_parametres").upsert(valeurs, { onConflict: "entreprise_id" }).select("entreprise_id");
    if (error || !data?.length) {
      setMessage({ ok: false, texte: error?.message ?? "Enregistrement refusé (droits ou second facteur)." });
    } else {
      setMessage({ ok: true, texte: "Paramètres enregistrés." });
      setForm(valeurs);
      setNumeroMin(valeurs.prochain_numero);
    }
    setEnregistrement(false);
  }

  if (!form) return <div className="p-8 text-gray-600">{message?.texte ?? "Chargement…"}</div>;

  const numeroExemple = `${form.prefixe_numero}${String(form.prochain_numero).padStart(5, "0")}`;
  return (
    <form onSubmit={enregistrer} className="max-w-3xl space-y-8 p-4 md:p-8">
      <div>
        <h1 className="text-3xl font-bold">Paramètres de facturation</h1>
        <p className="mt-2 text-gray-600">Toutes les mentions des factures viennent d&apos;ici : rien n&apos;est écrit dans le code.</p>
      </div>

      {GROUPES.map((g) => (
        <fieldset key={g.titre} className="space-y-3 rounded-lg border border-gray-200 p-4">
          <legend className="px-1 font-semibold">{g.titre}</legend>
          {g.aide && <p className="text-sm text-gray-600">{g.aide}</p>}
          <div className="grid gap-3 md:grid-cols-2">
            {g.champs.map((c) => (
              <label key={c.cle} className="text-sm">
                <span className="block text-gray-700">{c.libelle}</span>
                <input value={String(form[c.cle] ?? "")} maxLength={c.max} autoComplete="off"
                  onChange={(e) => modifier(c.cle, e.target.value as never)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3" />
                {c.aide && <span className="mt-1 block text-xs text-gray-500">{c.aide}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <fieldset className="space-y-3 rounded-lg border border-gray-200 p-4">
        <legend className="px-1 font-semibold">Numérotation et règles</legend>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            <span className="block text-gray-700">Préfixe</span>
            <input value={form.prefixe_numero} maxLength={7} onChange={(e) => modifier("prefixe_numero", e.target.value.toUpperCase())} className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3" />
          </label>
          <label className="text-sm">
            <span className="block text-gray-700">Prochain numéro</span>
            <input type="number" min={numeroMin} max={99999} value={form.prochain_numero}
              onChange={(e) => modifier("prochain_numero", Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3" />
            <span className="mt-1 block text-xs text-gray-500">La prochaine facture émise portera le n° {numeroExemple}. Il ne peut pas redescendre sous un numéro déjà émis.</span>
          </label>
          <label className="text-sm">
            <span className="block text-gray-700">Date de la facture</span>
            <select value={form.date_facture_mode} onChange={(e) => modifier("date_facture_mode", e.target.value as ParametresFacturation["date_facture_mode"])} className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3">
              <option value="dernier_jour_mois">Dernier jour du mois facturé</option>
              <option value="date_generation">Jour de la génération</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="block text-gray-700">Facturer les prestations à partir du</span>
            <input type="date" value={form.facturer_depuis ?? ""} onChange={(e) => modifier("facturer_depuis", e.target.value || null)} className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3" />
            <span className="mt-1 block text-xs text-gray-500">Ce qui précède a été facturé hors de l&apos;application et ne sera jamais repris. Proposé au premier jour du mois lors du premier réglage. Vide : tout l&apos;historique non facturé est repris.</span>
          </label>
          <label className="text-sm">
            <span className="block text-gray-700">Prestations d&apos;un mois déjà facturé</span>
            <select value={form.tardives_mode} onChange={(e) => modifier("tardives_mode", e.target.value as ParametresFacturation["tardives_mode"])} className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3">
              <option value="reporter">Reporter sur la facture suivante</option>
              <option value="signaler">Reporter et signaler dans le brouillon</option>
            </select>
          </label>
        </div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" checked={form.assujetti_tva} onChange={(e) => modifier("assujetti_tva", e.target.checked)} />
          Assujetti à la TVA (sinon : « montant de la facture défiscalisé »)
        </label>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-gray-200 p-4">
        <legend className="px-1 font-semibold">Génération automatique</legend>
        <label className="flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" checked={form.generation_auto} onChange={(e) => modifier("generation_auto", e.target.checked)} />
          Créer les brouillons le 1er de chaque mois à 06:00 (heure de Zurich)
        </label>
        <label className="block text-sm">
          <span className="block text-gray-700">E-mail du récapitulatif (facultatif)</span>
          <input type="email" value={form.email_notification} maxLength={254} onChange={(e) => modifier("email_notification", e.target.value)} className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 px-3" />
        </label>
      </fieldset>

      <div className="flex items-center gap-4">
        <Button type="submit" loading={enregistrement}>Enregistrer</Button>
        {message && <p className={message.ok ? "text-green-700" : "text-red-700"}>{message.texte}</p>}
      </div>
    </form>
  );
}
