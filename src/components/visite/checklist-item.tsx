"use client";

import { useState, useCallback, useEffect } from "react";
import { PhotoCapture } from "./photo-capture";
import { PhotoAiAnalysis } from "./photo-ai-analysis";
import { LegalAssistant } from "./legal-assistant";
import { usePhotoUpload } from "@/hooks/use-photo-upload";
import { VALEURS_REPONSE, LABELS_REPONSE, stripMarkdown } from "@/lib/utils/constants";
import { SigneEtat, etatDeValeur } from "@/components/ui/signe-etat";
import type { Tables } from "@/types/database";

interface ChecklistItemProps {
  pointControle: Tables<"points_controle">;
  chantierId: string;
  visiteId: string;
  reponseId: string;
  initialOrigin: import("@/lib/offline/db").ResponseOrigin;
  initialValeur?: string | null;
  initialRemarque?: string | null;
  initialPhotos?: string[];
  onChange: (data: {
    point_controle_id: string;
    valeur: string;
    remarque: string | null;
    photos: string[];
    origin: import("@/lib/offline/db").ResponseOrigin;
  }) => void;
  documents?: Tables<"point_controle_documents">[];
  /** Rang du point dans la visite (affiché « Point n »). */
  numero?: number;
  /** Premier point sans réponse : encadré marine, c'est le suivant à traiter. */
  enCours?: boolean;
  /** Réduit à une ligne ; le contenu reste monté, photos et envoi compris. */
  replie?: boolean;
  onDeplier: (pointId: string) => void;
  /** Remarque écrite avant la réponse, retrouvée sur l'appareil. */
  brouillonRemarque?: string;
  /** Conserve une remarque sans réponse ; `false` si l'appareil refuse. */
  onBrouillon: (pointId: string, remarque: string) => boolean;
  /** Dit si le point porte une remarque ou une photo sans réponse. */
  onContenuSansReponse: (pointId: string, present: boolean) => void;
  linkedDocs?: { id: string; titre: string; fichier_url: string; type_fichier: string }[];
}

// Chaque réponse porte son panneau d'état ; la sélection reprend la couleur du
// panneau en bordure et en fond clair, le texte reste foncé (lisible au soleil).
const VALEUR_OPTIONS = [
  { value: VALEURS_REPONSE.CONFORME, choisi: "border-green-600 bg-green-50 text-green-800" },
  { value: VALEURS_REPONSE.NON_CONFORME, choisi: "border-red-600 bg-red-50 text-red-800" },
  { value: VALEURS_REPONSE.REMARQUES, choisi: "border-amber-500 bg-amber-50 text-amber-900" },
  { value: VALEURS_REPONSE.PAS_NECESSAIRE, choisi: "border-gray-600 bg-gray-100 text-gray-800" },
];

export function ChecklistItem({
  pointControle,
  chantierId,
  visiteId,
  reponseId,
  initialOrigin,
  initialValeur,
  initialRemarque,
  initialPhotos = [],
  onChange,
  documents = [],
  linkedDocs = [],
  numero,
  enCours = false,
  replie = false,
  onDeplier,
  brouillonRemarque,
  onBrouillon,
  onContenuSansReponse,
}: ChecklistItemProps) {
  const [origin] = useState(initialOrigin);
  const [valeur, setValeur] = useState(initialValeur ?? "");
  // Une réponse existante fait foi ; le brouillon ne sert que sans elle.
  const [remarque, setRemarque] = useState((initialValeur ? initialRemarque : brouillonRemarque) ?? "");
  const [nonConserve, setNonConserve] = useState(false);

  const photoUpload = usePhotoUpload({
    chantierId,
    visiteId,
    reponseId,
    pointId: pointControle.id,
  });

  useEffect(() => {
    photoUpload.initPhotos(initialPhotos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const contenuSansReponse = !valeur && (remarque.trim() !== "" || photoUpload.photos.length > 0);
  useEffect(() => {
    onContenuSansReponse(pointControle.id, contenuSansReponse);
  }, [onContenuSansReponse, pointControle.id, contenuSansReponse]);

  const emitChange = useCallback(
    (newValeur: string, newRemarque: string, newPhotos: string[]) => {
      if (newValeur) {
        onChange({
          point_controle_id: pointControle.id,
          origin,
          valeur: newValeur,
          remarque: newRemarque || null,
          photos: newPhotos,
        });
      }
    },
    [onChange, pointControle.id, origin]
  );

  function handleValeurChange(v: string) {
    setValeur(v);
    emitChange(v, remarque, photoUpload.photos);
  }

  function handleRemarqueChange(r: string) {
    setRemarque(r);
    conserver(r);
    emitChange(valeur, r, photoUpload.photos);
  }

  // Sans réponse, la file hors ligne ne prend rien : le brouillon le fait.
  function conserver(r: string) {
    if (!valeur) setNonConserve(!onBrouillon(pointControle.id, r));
  }

  async function handlePhotoCapture(file: File) {
    const url = await photoUpload.uploadPhoto(file);
    if (url) {
      const newPhotos = [...photoUpload.photos, url];
      emitChange(valeur, remarque, newPhotos);
    }
  }

  async function handlePhotoRemove(url: string) {
    const newPhotos = photoUpload.photos.filter((p) => p !== url);
    if (await photoUpload.removePhoto(url)) emitChange(valeur, remarque, newPhotos);
  }

  async function handleReplaceAnnotated(oldUrl: string, blob: Blob) {
    const newUrl = await photoUpload.replacePhoto(oldUrl, blob);
    if (newUrl) {
      const newPhotos = photoUpload.photos.map((p) => (p === oldUrl ? newUrl : p));
      emitChange(valeur, remarque, newPhotos);
    }
  }

  function handleAiRemarque(suggested: string) {
    const cleaned = stripMarkdown(suggested);
    const newRemarque = remarque
      ? `${remarque}\n${cleaned}`
      : cleaned;
    setRemarque(newRemarque);
    conserver(newRemarque);
    emitChange(valeur, newRemarque, photoUpload.photos);
  }

  function handleAiConformite(suggested: string) {
    setValeur(suggested);
    emitChange(suggested, remarque, photoUpload.photos);
  }

  return (
    <fieldset
      id={`point-${pointControle.id}`}
      disabled={!photoUpload.ready}
      className={`min-w-0 scroll-mt-40 bg-white rounded-lg ${replie ? "p-1" : "p-4 sm:p-5"} ${enCours ? "border-2 border-marine" : "border border-trait"}`}
    >
      {replie && (
        <button
          type="button"
          onClick={() => onDeplier(pointControle.id)}
          aria-expanded={false}
          className="w-full min-h-touch flex items-center gap-2 px-3 py-2 text-left"
        >
          <SigneEtat etat={etatDeValeur(valeur)} taille={16} />
          {numero !== undefined && <span className="text-[13px] font-bold text-gray-600 whitespace-nowrap">Point {numero}</span>}
          <span className="flex-1 min-w-0 text-sm font-semibold text-marine">{pointControle.intitule}</span>
          <span translate="no" className="material-symbols-outlined text-gray-600">expand_more</span>
        </button>
      )}
      <div hidden={replie} className="space-y-4">
      {!photoUpload.ready && <p role="status" className="text-sm text-gray-600">Reprise des photos locales…</p>}
      <div>
        <p className="flex items-center gap-2 text-[13px] font-bold text-gray-600">
          <SigneEtat etat={etatDeValeur(valeur)} taille={16} />
          {numero !== undefined && <span>Point {numero}</span>}
          {pointControle.base_legale && (
            <span className="font-semibold">{numero !== undefined && "· "}{pointControle.base_legale}</span>
          )}
        </p>
        <p className="mt-1.5 text-[17px] sm:text-lg font-bold leading-snug text-marine">{pointControle.intitule}</p>
        {pointControle.critere && (
          <p className="text-sm text-gray-700 mt-1">
            Critère : {pointControle.critere}
          </p>
        )}
        {pointControle.explications && (
          <p className="text-sm text-gray-600 mt-1">
            {pointControle.explications}
          </p>
        )}
        {(documents.length > 0 || linkedDocs.length > 0) && (
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            {documents.map((doc) => (
              <a
                key={doc.id}
                href={doc.fichier_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 min-h-touch text-[13px] font-semibold text-marine bg-gray-100 border border-trait rounded-lg hover:bg-blue-50 transition-colors"
              >
                <span translate="no" className="material-symbols-outlined text-lg">picture_as_pdf</span>
                {doc.nom}
              </a>
            ))}
            {linkedDocs.map((doc) => (
              <a
                key={doc.id}
                href={doc.fichier_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 min-h-touch text-[13px] font-semibold text-marine bg-gray-100 border border-trait rounded-lg hover:bg-blue-50 transition-colors"
              >
                <span translate="no" className="material-symbols-outlined text-lg">
                  {doc.type_fichier === "pdf" ? "picture_as_pdf" : "image"}
                </span>
                {doc.titre}
              </a>
            ))}
          </div>
        )}
      </div>

      <div role="group" aria-label="Réponse" className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {VALEUR_OPTIONS.map((opt) => {
          const choisi = valeur === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={choisi}
              onClick={() => handleValeurChange(opt.value)}
              className={`flex items-center gap-2.5 px-3 min-h-16 rounded-lg border-2 text-[15px] text-left leading-tight transition-colors ${
                choisi ? `${opt.choisi} font-bold` : "border-gray-400 bg-white text-gray-800 font-semibold hover:border-marine hover:bg-gray-50"
              }`}
            >
              <SigneEtat etat={etatDeValeur(opt.value)} taille={26} />
              {LABELS_REPONSE[opt.value]}
            </button>
          );
        })}
      </div>

      {/* Conséquence annoncée : la NC naît à la clôture (procédure serveur),
          son numéro n'existe pas encore et ne se calcule pas ici. */}
      {valeur === "non_conforme" && (
        <p className="flex items-center gap-2 text-[13px] font-bold text-red-700">
          <SigneEtat etat="non_conforme" taille={14} />
          Une non-conformité sera créée à la clôture de la visite.
        </p>
      )}

      {contenuSansReponse && (
        <p role="status" className="flex items-center gap-2 text-[13px] font-bold text-amber-900">
          <SigneEtat etat="remarques" taille={14} />
          {nonConserve ? "Texte non conservé sur cet appareil — choisissez une réponse pour l’enregistrer" : "Choisissez une réponse pour enregistrer"}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
      <div>
        <label htmlFor={`remarque-${pointControle.id}`} className="block text-sm font-semibold text-gray-700 mb-1">
          Remarque
        </label>
        <textarea
          id={`remarque-${pointControle.id}`}
          value={remarque}
          onChange={(e) => {
            handleRemarqueChange(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = e.target.scrollHeight + "px";
          }}
          onFocus={(e) => {
            e.target.style.height = "auto";
            e.target.style.height = e.target.scrollHeight + "px";
          }}
          rows={2}
          className="w-full min-h-touch rounded-lg border border-gray-400 px-3 py-2.5 text-[15px] text-gray-900 placeholder:text-gray-500 focus:border-marine focus:ring-2 focus:ring-blue-200 focus:outline-none resize-none overflow-hidden"
          placeholder="Constat, emplacement, mesure prise…"
        />
      </div>

      <PhotoCapture
        photos={photoUpload.photos}
        uploading={photoUpload.uploading}
        error={photoUpload.error}
        canAddMore={photoUpload.canAddMore}
        onCapture={handlePhotoCapture}
        onRemove={handlePhotoRemove}
        onReplaceAnnotated={handleReplaceAnnotated}
        resoudreApercu={photoUpload.resoudreApercu}
        nbEnAttente={photoUpload.nbEnAttente}
      />
      </div>

      {/* Analyse IA — seulement sur une photo réellement montée : la route
          serveur télécharge l'image, une photo encore en attente n'existe pas
          pour elle. */}
      {photoUpload.photos.length > 0 &&
        photoUpload.nbEnAttente === 0 && (
        <PhotoAiAnalysis
          photoUrl={photoUpload.photos[photoUpload.photos.length - 1]}
          visiteId={visiteId}
          pointControle={pointControle.intitule}
          critere={pointControle.critere ?? undefined}
          onApplyRemarque={handleAiRemarque}
          onApplyConformite={handleAiConformite}
        />
      )}

      {/* Assistant juridique */}
      <LegalAssistant
        context={{
          intitule: pointControle.intitule,
          critere: pointControle.critere,
          baseLegale: pointControle.base_legale,
          objet: pointControle.objet,
        }}
        onInsertRemarque={handleAiRemarque}
      />
      </div>
    </fieldset>
  );
}
