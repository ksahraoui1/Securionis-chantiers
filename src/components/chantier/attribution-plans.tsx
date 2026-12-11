"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  versionPrecedente,
  versionSuivante,
  type TypePlan,
} from "@/lib/utils/plans-pe-exe";

export interface PlanCandidat {
  id: string;
  nom: string;
  fichier_nom: string;
  categorie: string;
  plan_type: string | null;
  plan_version: number | null;
}

interface AttributionPlansProps {
  chantierId: string;
  /** Documents du chantier dans un format comparable (PDF ou image). */
  candidats: PlanCandidat[];
}

function libelle(doc: PlanCandidat): string {
  const marque =
    doc.plan_type && doc.plan_version ? ` — ${doc.plan_type} V${doc.plan_version}` : "";
  return `${doc.nom}${marque}`;
}

function premierDuType(candidats: PlanCandidat[], type: TypePlan): PlanCandidat | null {
  return (
    [...candidats]
      .filter((d) => d.plan_type === type)
      .sort((a, b) => (b.plan_version ?? 0) - (a.plan_version ?? 0))[0] ?? null
  );
}

/**
 * Choix du plan PE et du plan EXE quand le chantier n'en a pas encore de
 * marqués.
 *
 * La comparaison ne retient que les documents portant `plan_type`. Un plan
 * déposé dans la catégorie « Plans » sans être marqué restait donc invisible,
 * et la page demandait d'ajouter un plan déjà présent — le marquage n'existait
 * que dans le menu « ⋮ » de chaque document. Ici, l'utilisateur désigne les
 * deux plans parmi les documents existants et ils sont marqués d'un seul geste.
 */
export function AttributionPlans({ chantierId, candidats }: AttributionPlansProps) {
  const pePropose = premierDuType(candidats, "PE");
  const exePropose = premierDuType(candidats, "EXE");
  const libres = candidats.filter((d) => !d.plan_type);

  const [idPE, setIdPE] = useState(pePropose?.id ?? libres[0]?.id ?? "");
  const [idEXE, setIdEXE] = useState(
    exePropose?.id ?? libres.find((d) => d.id !== (pePropose?.id ?? libres[0]?.id))?.id ?? ""
  );
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const identiques = idPE !== "" && idPE === idEXE;
  const pret = idPE !== "" && idEXE !== "" && !identiques;

  /**
   * Marque un document et renvoie l'état des documents après marquage : le
   * second marquage doit numéroter en tenant compte du premier (un document
   * passé d'EXE à PE ne compte plus parmi les EXE).
   */
  async function marquer(
    docs: PlanCandidat[],
    docId: string,
    type: TypePlan
  ): Promise<PlanCandidat[]> {
    const doc = docs.find((d) => d.id === docId);
    if (!doc || doc.plan_type === type) return docs;

    const version = versionSuivante(docs, type, docId);
    const supabase = createClient();
    // `.select()` : un refus RLS ne lève aucune erreur, il ne touche aucune ligne.
    const { data, error } = await supabase
      .from("documents")
      .update({
        plan_type: type,
        plan_version: version,
        parent_version_id: versionPrecedente(docs, type, version, docId),
        updated_at: new Date().toISOString(),
      })
      .eq("id", docId)
      .select("id");

    if (error) throw new Error(error.message);
    if (!data || data.length === 0) {
      throw new Error(
        "Le marquage a été refusé : vous n'êtes pas rattaché à ce chantier. Demandez à un administrateur de vous y rattacher."
      );
    }
    return docs.map((d) =>
      d.id === docId ? { ...d, plan_type: type, plan_version: version } : d
    );
  }

  async function comparer() {
    if (!pret) return;
    setEnCours(true);
    setErreur(null);
    try {
      const apresPE = await marquer(candidats, idPE, "PE");
      await marquer(apresPE, idEXE, "EXE");
      // Un document neuf, et non une navigation client-side : c'est lui qui
      // porte la politique de sécurité de la page de comparaison (OpenCV.js).
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(
        `/chantiers/${chantierId}/comparaison?pe=${encodeURIComponent(idPE)}&exe=${encodeURIComponent(idEXE)}`
      );
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Les plans n'ont pas pu être marqués.");
      setEnCours(false);
    }
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#002855]">
          Choisir les deux plans à comparer
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Les plans du chantier ne sont pas encore désignés comme plan d&apos;enquête
          publique (PE) ou plan d&apos;exécution (EXE). Indiquez lequel est lequel : ils
          seront marqués dans les documents du chantier.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-xs font-semibold text-[#2E7D32] mb-1">
            Plan d&apos;enquête publique (PE)
          </span>
          <select
            value={idPE}
            onChange={(e) => setIdPE(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 min-h-[44px] text-sm"
          >
            <option value="">— Choisir un document —</option>
            {candidats.map((d) => (
              <option key={d.id} value={d.id}>
                {libelle(d)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-semibold text-[#E67E22] mb-1">
            Plan d&apos;exécution (EXE)
          </span>
          <select
            value={idEXE}
            onChange={(e) => setIdEXE(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 min-h-[44px] text-sm"
          >
            <option value="">— Choisir un document —</option>
            {candidats.map((d) => (
              <option key={d.id} value={d.id}>
                {libelle(d)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {identiques && (
        <p className="text-sm text-amber-700">
          Choisissez deux documents différents.
        </p>
      )}
      {erreur && (
        <p className="text-sm text-red-600 flex items-center gap-1">
          <span translate="no" className="material-symbols-outlined text-sm">error</span>
          {erreur}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={comparer}
          disabled={!pret || enCours}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 bg-[#002855] text-white font-medium rounded-lg hover:bg-[#002855]/90 disabled:opacity-50 transition-colors text-sm"
        >
          <span translate="no" className="material-symbols-outlined text-lg">compare_arrows</span>
          {enCours ? "Préparation…" : "Comparer ces deux plans"}
        </button>
      </div>
    </div>
  );
}
