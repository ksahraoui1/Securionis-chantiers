"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { useOfflineScope } from "@/components/ui/offline-provider";
import { offlinePreferenceKey, assertOfflineScope } from "@/lib/offline/scope";
import { getUnsyncedResponses } from "@/lib/offline/db";
import { ChecklistItem } from "./checklist-item";
import { PointSelector } from "./point-selector";
import { SelecteurPoints } from "./selecteur-points";
import { deduireRattachements, familleDuPoint, grouperParCategorie, type PointSelectionnable } from "@/lib/visites/selection-points";
import { useAutosave } from "@/hooks/use-autosave";
import type { Tables } from "@/types/database";
import { signerUrls } from "@/lib/utils/url-signee";
import { SigneEtat, etatDeValeur } from "@/components/ui/signe-etat";
import { BandeauAvancement } from "./bandeau-avancement";
import { lireBrouillon, modifierBrouillon, retirerRemarque, remarqueOrpheline } from "@/lib/visites/brouillons";
import { sansReponse, estRepliable, pointSuivant, estAffiche } from "@/lib/visites/saisie";

type LinkedDoc = {
  base_documentaire: { id: string; titre: string; fichier_url: string; type_fichier: string } | null;
};

type PointWithDocs = Tables<"points_controle"> & {
  categories: { libelle: string } | null;
  themes: { libelle: string } | null;
  point_controle_documents?: Tables<"point_controle_documents">[];
  point_controle_doc_liens?: LinkedDoc[];
};

const SELECT_POINT_CHECKLIST =
  "*, themes(libelle), categories(libelle), point_controle_documents(*), point_controle_doc_liens(base_documentaire(id, titre, fichier_url, type_fichier))";

// Bucket privé (SEC-03) : les fiches jointes aux points de contrôle
// (documents propres et base documentaire) se servent par URL signée.
// Un seul appel pour tous les points fournis.
async function signerDocuments(
  supabase: ReturnType<typeof createClient>,
  brut: PointWithDocs[],
): Promise<PointWithDocs[]> {
  const aSigner: string[] = [];
  brut.forEach((p) => {
    (p.point_controle_documents ?? []).forEach((d) => aSigner.push(d.fichier_url));
    (p.point_controle_doc_liens ?? []).forEach((l) => {
      if (l.base_documentaire) aSigner.push(l.base_documentaire.fichier_url);
    });
  });
  const signees = await signerUrls(supabase, aSigner);
  let k = 0;
  return brut.map((p) => ({
    ...p,
    point_controle_documents: (p.point_controle_documents ?? []).map((d) => ({
      ...d,
      fichier_url: signees[k++] ?? d.fichier_url,
    })),
    point_controle_doc_liens: (p.point_controle_doc_liens ?? []).map((l) =>
      l.base_documentaire
        ? {
            ...l,
            base_documentaire: {
              ...l.base_documentaire,
              fichier_url: signees[k++] ?? l.base_documentaire.fichier_url,
            },
          }
        : l,
    ),
  }));
}

interface ChecklistFormProps {
  visiteId: string;
  chantierId: string;
  categorieIds: string[];
  existingReponses: Record<
    string,
    { id: string; valeur: string; remarque: string | null; photos: string[]; base_revision?: string | null; local_revision?: string }
  >;
  onValidate: () => void;
  validating: boolean;
  editingDisabled?: boolean;
  peutCreerPoint?: boolean;
}

export function ChecklistForm({
  visiteId,
  chantierId,
  categorieIds,
  existingReponses,
  onValidate,
  validating,
  editingDisabled = false,
  peutCreerPoint = false,
}: ChecklistFormProps) {
  const scope = useOfflineScope();
  const [restoredResponses, setRestoredResponses] = useState(existingReponses);
  const [restoreError, setRestoreError] = useState(false);
  const [allPoints, setAllPoints] = useState<PointWithDocs[]>([]);
  const [points, setPoints] = useState<PointWithDocs[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAjout, setShowAjout] = useState(false);
  const [ajoutEnCours, setAjoutEnCours] = useState(false);
  const [ajoutErreur, setAjoutErreur] = useState<string | null>(null);
  const [themeIds, setThemeIds] = useState<string[]>([]);
  const [selectionDone, setSelectionDone] = useState(false);
  // Réponses saisies dans cette session ; les autres viennent de la reprise.
  const [valeursSaisies, setValeursSaisies] = useState<Record<string, string>>({});
  const { save, saveStatus } = useAutosave(visiteId);
  // L'arbre n'est rendu que dans le navigateur (OfflineProvider) : le
  // stockage local se lit dès l'initialisation.
  const [cleBrouillon] = useState(() => offlinePreferenceKey(scope, `visite-brouillon-${visiteId}`));
  const [brouillonInitial] = useState(() => lireBrouillon(localStorage, cleBrouillon));
  const [avecContenu, setAvecContenu] = useState<ReadonlySet<string>>(() => new Set());
  const [blocage, setBlocage] = useState(false);
  const [replies, setReplies] = useState<ReadonlySet<string>>(() => new Set());
  const [filtre, setFiltre] = useState<ReadonlySet<string> | null>(null);
  const [curseur, setCurseur] = useState<string | null>(null);
  const bandeau = useRef<HTMLDivElement>(null);

  const handleBrouillon = useCallback(
    (pointId: string, remarque: string) =>
      modifierBrouillon(localStorage, cleBrouillon, (b) => ({ ...b, remarques: { ...b.remarques, [pointId]: remarque } })),
    [cleBrouillon],
  );

  const handleContenu = useCallback((pointId: string, present: boolean) => {
    setAvecContenu((prev) => {
      if (prev.has(pointId) === present) return prev;
      const next = new Set(prev);
      if (present) next.add(pointId);
      else next.delete(pointId);
      return next;
    });
  }, []);

  // Load points based on current themeIds
  const loadPoints = useCallback(async (currentThemeIds: string[]) => {
    try {
    const pending = (await getUnsyncedResponses(scope)).filter(r => r.visite_id === visiteId);
    const restored = { ...existingReponses };
    for (const r of pending) restored[r.point_controle_id] = { id: existingReponses[r.point_controle_id]?.id ?? r.point_controle_id, valeur: r.valeur, remarque: r.remarque, photos: r.photos, base_revision: r.base_revision, local_revision: r.revision };
    assertOfflineScope(scope);
    setRestoredResponses(restored);
    // À la réouverture, les points sans suite à donner arrivent repliés.
    setReplies(new Set(Object.entries(restored).filter(([, r]) => estRepliable(r.valeur)).map(([id]) => id)));
    // Un point qui a déjà sa réponse n'a plus besoin de brouillon.
    modifierBrouillon(localStorage, cleBrouillon, (b) => Object.entries(restored).reduce(
      (acc, [id, r]) => (remarqueOrpheline(acc.remarques[id], r.remarque) ? acc : retirerRemarque(acc, id)), b));
    const supabase = createClient();

    let query = supabase
      .from("points_controle")
      .select(SELECT_POINT_CHECKLIST)
      .eq("actif", true)
      .order("intitule");

    if (currentThemeIds.length > 0) {
      query = query.in("theme_id", currentThemeIds);
    } else if (categorieIds.length > 0) {
      query = query.in("categorie_id", categorieIds);
    }

    const { data } = await query;
    if (data) {
      const loaded = await signerDocuments(supabase, data as PointWithDocs[]);
      setAllPoints(loaded);

      // Si des réponses existent déjà, on saute la sélection (visite reprise)
      const hasExistingReponses = Object.keys(restored).length > 0;
      if (hasExistingReponses) {
        setPoints(loaded);
        setSelectionDone(true);
      } else {
        // Vérifier si une sélection précédente existe en localStorage
        const storedSelection = localStorage.getItem(offlinePreferenceKey(scope, `visite-selected-points-${visiteId}`));
        if (storedSelection) {
          try {
            const savedIds = new Set<string>(JSON.parse(storedSelection));
            const filtered = loaded.filter((p) => savedIds.has(p.id));
            if (filtered.length > 0) {
              setPoints(filtered);
              setSelectionDone(true);
            }
          } catch { /* ignore parse errors */ }
        }
      }
    }
    setLoading(false);
    } catch { if (!scope.signal.aborted) { setRestoreError(true); setLoading(false); } }
  }, [scope, visiteId, categorieIds, existingReponses, cleBrouillon]);

  // Initial load
  useEffect(() => {
    let initialThemeIds: string[] = [];
    try {
      const stored = localStorage.getItem(offlinePreferenceKey(scope, `visite-themes-${visiteId}`));
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      if (Array.isArray(parsed)) initialThemeIds = parsed.filter((id): id is string => typeof id === "string");
    } catch { /* La restauration IndexedDB reste obligatoire ci-dessous. */ }
    setThemeIds(initialThemeIds);

    loadPoints(initialThemeIds);
  }, [scope, categorieIds, visiteId, loadPoints]);

  // Ajout de points en cours de visite — les points existants et leurs
  // réponses restent en place, seuls les nouveaux sont chargés.
  async function handlePointsAdded(choisis: PointSelectionnable[]) {
    const existingIds = new Set(points.map((p) => p.id));
    const nouveaux = choisis.filter((p) => !existingIds.has(p.id));
    if (nouveaux.length === 0) {
      setShowAjout(false);
      return;
    }
    setAjoutEnCours(true);
    setAjoutErreur(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("points_controle")
        .select(SELECT_POINT_CHECKLIST)
        .in("id", nouveaux.map((p) => p.id))
        .order("intitule");
      if (error || !data) throw error ?? new Error("lecture");
      const toAdd = await signerDocuments(supabase, data as PointWithDocs[]);

      const merged = [...new Set([...themeIds, ...deduireRattachements(nouveaux).themeIds])];
      setThemeIds(merged);
      localStorage.setItem(offlinePreferenceKey(scope, `visite-themes-${visiteId}`), JSON.stringify(merged));
      setAllPoints((prev) => [...prev.filter((p) => !toAdd.some((n) => n.id === p.id)), ...toAdd]);
      const updated = [...points, ...toAdd];
      setPoints(updated);
      // Mettre à jour la sélection sauvegardée
      localStorage.setItem(
        offlinePreferenceKey(scope, `visite-selected-points-${visiteId}`),
        JSON.stringify(updated.map((p) => p.id)),
      );
      setShowAjout(false);
    } catch {
      setAjoutErreur("Impossible de charger les points choisis. Vérifiez la connexion et réessayez.");
    } finally {
      setAjoutEnCours(false);
    }
  }

  // Handle point selection confirmation
  function handleSelectionConfirm(selectedIds: string[]) {
    const selectedSet = new Set(selectedIds);
    setPoints(allPoints.filter((p) => selectedSet.has(p.id)));
    setSelectionDone(true);
    // Sauvegarder la sélection pour reprise
    localStorage.setItem(offlinePreferenceKey(scope, `visite-selected-points-${visiteId}`), JSON.stringify(selectedIds));
  }

  const handleChange = useCallback(
    (data: {
      point_controle_id: string;
      valeur: string;
      remarque: string | null;
      photos: string[];
      origin: import("@/lib/offline/db").ResponseOrigin;
    }) => {
      setValeursSaisies((prev) => (prev[data.point_controle_id] === data.valeur ? prev : { ...prev, [data.point_controle_id]: data.valeur }));
      void save({
        visite_id: visiteId,
        point_controle_id: data.point_controle_id,
        valeur: data.valeur,
        remarque: data.remarque,
        photos: data.photos,
        origin: data.origin,
      }).then((ecrit) => {
        if (ecrit) modifierBrouillon(localStorage, cleBrouillon, (b) =>
          remarqueOrpheline(b.remarques[data.point_controle_id], data.remarque) ? b : retirerRemarque(b, data.point_controle_id));
      });
    },
    [save, visiteId, cleBrouillon]
  );

  if (restoreError) return <p role="alert" className="text-red-700">Impossible de reprendre les données locales. Rechargez la page avant de modifier cette visite.</p>;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-gray-600" role="status">
          Chargement des points de contrôle...
        </div>
      </div>
    );
  }

  // Étape 1 : sélection des points à contrôler
  if (!selectionDone && allPoints.length > 0) {
    return (
      <PointSelector
        points={allPoints}
        onConfirm={handleSelectionConfirm}
      />
    );
  }

  const valeurDe = (id: string) => valeursSaisies[id] ?? restoredResponses[id]?.valeur ?? "";
  // Ordre de tournée : famille, catégorie, intitulé.
  const groupes = grouperParCategorie(points);
  const ordre = groupes.flatMap((g) => g.points);
  const ids = ordre.map((p) => p.id);
  const prochain = pointSuivant(ids, valeurDe, curseur);
  const suivantId = curseur && !valeurDe(curseur) ? curseur : prochain;
  const affiches = new Set(ids.filter((id) => estAffiche(id, filtre, valeurDe)));
  // L'intertitre accompagne le premier point affiché de son groupe.
  const intertitres = new Map<string, string>();
  for (const g of groupes) {
    const premier = g.points.find((p) => affiches.has(p.id));
    if (premier) intertitres.set(premier.id, `${g.famille} · ${g.libelle}`);
  }

  // Rouvre le point visé, puis l'amène sous le bandeau, quelle que soit sa hauteur.
  function allerA(id: string) {
    if (!affiches.has(id)) setFiltre(null);
    setCurseur(id);
    setReplies((prev) => new Set([...prev].filter((x) => x !== id)));
    requestAnimationFrame(() => {
      const cible = document.getElementById(`point-${id}`);
      if (!cible) return;
      const barre = bandeau.current;
      if (barre) cible.style.scrollMarginTop = `${(parseFloat(getComputedStyle(barre).top) || 0) + barre.offsetHeight + 8}px`;
      cible.scrollIntoView({ behavior: "smooth" });
    });
  }

  function handleSuivant() {
    if (!prochain) return;
    setReplies(new Set(ids.filter((id) => estRepliable(valeurDe(id)))));
    allerA(prochain);
  }

  const manquants = sansReponse(ids, valeurDe, avecContenu);
  function handleValider() {
    // Saisie figée : c'est le rejeu d'une clôture déjà demandée.
    if (!editingDisabled && manquants.length > 0) {
      setBlocage(true);
      allerA(manquants[0]);
      return;
    }
    setBlocage(false);
    onValidate();
  }
  const familles: FamilleVisite[] = [];
  for (const p of ordre) {
    const nom = familleDuPoint(p);
    let f = familles.find((x) => x.nom === nom);
    if (!f) { f = { nom, premierId: p.id, repondus: 0, total: 0 }; familles.push(f); }
    // La pastille vise le premier point affiché, sans lever le filtre.
    else if (affiches.has(p.id) && !affiches.has(f.premierId)) f.premierId = p.id;
    f.total += 1;
    if (valeurDe(p.id) !== "") f.repondus += 1;
  }
  const etatSauvegarde =
    saveStatus === "saving" ? { texte: "Enregistrement…", alerte: false }
    : saveStatus === "saved" ? { texte: "Enregistré", alerte: false }
    : saveStatus === "saved-offline" ? { texte: "Hors ligne · conservé sur l’appareil", alerte: true }
    : saveStatus === "conflict" ? { texte: "Saisie conservée — vérification requise", alerte: true }
    : saveStatus === "error" ? { texte: "Erreur de sauvegarde", alerte: true }
    : null;

  return (
    <div className="space-y-4">
      <BandeauAvancement
        ref={bandeau}
        etats={ordre.map((p) => etatDeValeur(valeurDe(p.id)))}
        sauvegarde={etatSauvegarde}
        filtreActif={filtre !== null}
        onFiltre={() => setFiltre(filtre ? null : new Set(ids.filter((id) => !valeurDe(id))))}
        onSuivant={prochain ? handleSuivant : null}
      />

      <div className={familles.length > 1 ? "space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-6 lg:items-start" : ""}>
      <FamillesVisite familles={familles} onAller={allerA} />
      <div className="min-w-0 space-y-4">
      <fieldset disabled={editingDisabled} className="min-w-0 space-y-4">
      {points.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-10 text-center text-gray-700">
          <p className="font-semibold text-marine">Aucun point de contrôle dans cette visite.</p>
          <p className="mt-1 text-sm">Ajoutez les points à contrôler avec le bouton ci-dessous.</p>
        </div>
      ) : (
        ordre.map((point, index) => {
          const existing = restoredResponses[point.id];
          const titre = intertitres.get(point.id);
          return (
            <div key={point.id} hidden={!affiches.has(point.id)} className="space-y-2">
            {titre && <h2 className="pt-2 text-sm font-bold text-gray-700">{titre}</h2>}
            <ChecklistItem
              replie={replies.has(point.id)}
              onActif={setCurseur}
              onDeplier={allerA}
              numero={index + 1}
              enCours={point.id === suivantId}
              pointControle={point}
              chantierId={chantierId}
              visiteId={visiteId}
              reponseId={existing?.id ?? point.id}
              initialOrigin={existing ? { base_revision: existing.base_revision, local_revision: existing.local_revision } : { base_revision: null }}
              initialValeur={existing?.valeur}
              initialRemarque={existing?.remarque}
              initialPhotos={existing?.photos ?? []}
              onChange={handleChange}
              brouillonRemarque={brouillonInitial.remarques[point.id]}
              onBrouillon={handleBrouillon}
              onContenuSansReponse={handleContenu}
              documents={point.point_controle_documents ?? []}
              linkedDocs={(point.point_controle_doc_liens ?? [])
                .map((l) => l.base_documentaire)
                .filter((d): d is NonNullable<typeof d> => d !== null)}
            />
            </div>
          );
        })
      )}

      {points.length > 0 && affiches.size === 0 && (
        <p role="status" className="rounded-lg border border-trait bg-white px-4 py-6 text-center text-sm font-semibold text-marine">
          Tous les points ont une réponse.
        </p>
      )}

      {/* Ajout de points existants ou nouveaux */}
      {showAjout ? (
        <div className="rounded-lg border-2 border-marine bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-marine">Ajouter des points</h2>
            <button
              type="button"
              onClick={() => setShowAjout(false)}
              aria-label="Fermer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-500 hover:text-gray-700"
            >
              <span translate="no" className="material-symbols-outlined">close</span>
            </button>
          </div>
          {ajoutErreur && <p role="alert" className="text-sm text-red-700">{ajoutErreur}</p>}
          <SelecteurPoints
            peutCreer={peutCreerPoint}
            dejaPresents={points.map((p) => p.id)}
            enCours={ajoutEnCours}
            libelleAction={(n) => (n === 0 ? "Cochez au moins un point" : `Ajouter ${n} point${n > 1 ? "s" : ""}`)}
            onConfirm={handlePointsAdded}
            onCancel={() => setShowAjout(false)}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowAjout(true)}
          className="w-full py-3 min-h-[52px] text-[15px] font-semibold bg-white text-marine border-2 border-marine rounded-lg hover:bg-blue-50 flex items-center justify-center gap-2"
        >
          <span translate="no" className="material-symbols-outlined text-lg">add</span>
          Ajouter des points{peutCreerPoint ? " (existants ou nouveaux)" : ""}
        </button>
      )}

      </fieldset>

      <div className="sticky bottom-0 -mx-4 sm:mx-0 bg-white/95 backdrop-blur-sm px-4 sm:px-0 pt-3 pb-5 border-t border-trait">
        {blocage && manquants.length > 0 && (
          <p role="alert" className="mb-2 flex items-start gap-2 text-sm font-bold text-amber-900">
            <SigneEtat etat="remarques" taille={16} />
            <span>Choisissez une réponse pour : {manquants.slice(0, 5).map((id) => `Point ${ids.indexOf(id) + 1}`).join(", ")}{manquants.length > 5 && ` et ${manquants.length - 5} autres`}</span>
          </p>
        )}
        <button
          type="button"
          onClick={handleValider}
          disabled={validating}
          className="w-full py-4 min-h-[56px] bg-up text-nuit font-bold rounded-lg hover:bg-amber-400 disabled:opacity-50 text-lg transition-colors"
        >
          {validating ? "Validation en cours..." : "Valider la visite"}
        </button>
      </div>
      </div>
      </div>
    </div>
  );
}

interface FamilleVisite { nom: string; premierId: string; repondus: number; total: number }

/**
 * Familles de la visite : colonne à partir de 1024 px, rangée défilante en
 * dessous. Chaque famille mène à son premier point.
 */
function FamillesVisite({ familles, onAller }: { familles: FamilleVisite[]; onAller: (id: string) => void }) {
  if (familles.length < 2) return null;
  return (
    <nav aria-label="Familles de la visite" className="min-w-0 lg:sticky lg:top-[calc(var(--h-nav,4rem)+5.5rem)] rounded-lg bg-fond border border-trait p-2">
      <p className="hidden lg:block px-2 pt-1 pb-2 text-[13px] font-bold text-gray-700">Familles de la visite</p>
      <ul className="flex gap-2 overflow-x-auto lg:block">
        {familles.map((f) => {
          const complete = f.repondus === f.total;
          return (
            <li key={f.nom} className="shrink-0">
              <a
                href={`#point-${f.premierId}`}
                onClick={(e) => { e.preventDefault(); onAller(f.premierId); }}
                className="flex items-center gap-2 min-h-touch px-3 lg:px-2 rounded-md bg-white lg:bg-transparent whitespace-nowrap lg:whitespace-normal text-sm font-semibold text-marine hover:bg-white"
              >
                <SigneEtat etat={complete ? "conforme" : "vide"} taille={14} titre={complete ? "Famille complète" : undefined} />
                <span className="flex-1 min-w-0 leading-tight">{f.nom}</span>
                <span className="text-[13px] font-bold text-gray-700 tabular-nums">{f.repondus} / {f.total}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
