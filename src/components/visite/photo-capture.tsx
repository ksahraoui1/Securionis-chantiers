"use client";

import { useRef, useState } from "react";
import { MAX_PHOTOS } from "@/lib/utils/constants";
import { PhotoAnnotator } from "./photo-annotator";

interface PhotoCaptureProps {
  photos: string[];
  uploading: boolean;
  error: string | null;
  canAddMore: boolean;
  onCapture: (fichiers: File[]) => void;
  onRemove: (url: string) => void;
  onReplaceAnnotated?: (oldUrl: string, blob: Blob) => void;
  /**
   * URL réellement affichable pour une photo. Une photo prise hors ligne porte
   * son URL définitive — qui ne résout pas encore — et s'affiche via un aperçu
   * local. Par défaut, l'URL est utilisée telle quelle.
   */
  resoudreApercu?: (url: string) => string;
  /** Nombre de photos en attente d'envoi, pour le dire à l'inspecteur. */
  nbEnAttente?: number;
}

export function PhotoCapture({
  photos,
  uploading,
  error,
  canAddMore,
  onCapture,
  onRemove,
  onReplaceAnnotated,
  resoudreApercu,
  nbEnAttente,
}: PhotoCaptureProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  // Annotation d'une photo déjà prise, à la demande
  const [annotatingPhoto, setAnnotatingPhoto] = useState<string | null>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    // Copier avant de vider le champ : la liste du navigateur suit sa valeur.
    const fichiers = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (fichiers.length > 0) onCapture(fichiers);
  }

  function supprimer(url: string) {
    if (window.confirm("Supprimer cette photo ?")) onRemove(url);
  }

  function handleExistingAnnotateSave(blob: Blob) {
    if (annotatingPhoto && onReplaceAnnotated) {
      onReplaceAnnotated(annotatingPhoto, blob);
    }
    setAnnotatingPhoto(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-700">
          Photos ({photos.length}/{MAX_PHOTOS})
        </span>
        {!!nbEnAttente && nbEnAttente > 0 && (
          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
            <span translate="no" className="material-symbols-outlined text-[13px]">cloud_off</span>
            {nbEnAttente} en attente d&apos;envoi
          </span>
        )}
      </div>

      {photos.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
          {photos.map((url) => (
            <div key={url} className="space-y-1">
              <img
                src={resoudreApercu ? resoudreApercu(url) : url}
                alt="Photo contrôle"
                className="w-full aspect-square object-cover rounded-lg"
              />
              <div className="flex gap-1">
                {onReplaceAnnotated && (
                  <button
                    type="button"
                    onClick={() => setAnnotatingPhoto(url)}
                    aria-label="Annoter la photo"
                    title="Annoter"
                    className="flex-1 min-h-touch min-w-touch flex items-center justify-center rounded-lg border border-gray-400 bg-white text-marine"
                  >
                    <span translate="no" className="material-symbols-outlined text-xl">draw</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => supprimer(url)}
                  aria-label="Supprimer la photo"
                  title="Supprimer"
                  className="flex-1 min-h-touch min-w-touch flex items-center justify-center rounded-lg border border-red-600 bg-white text-red-700"
                >
                  <span translate="no" className="material-symbols-outlined text-xl">delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {canAddMore && (
        <div className="flex gap-2 flex-wrap">
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFile}
            className="hidden"
          />
          <input
            ref={galleryRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/heic"
            onChange={handleFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            disabled={uploading}
            className="bouton-secondaire"
          >
            <span translate="no" className="material-symbols-outlined text-lg">photo_camera</span>
            Appareil photo
          </button>
          <button
            type="button"
            onClick={() => galleryRef.current?.click()}
            disabled={uploading}
            className="bouton-secondaire"
          >
            <span translate="no" className="material-symbols-outlined text-lg">photo_library</span>
            Galerie
          </button>
        </div>
      )}

      {!canAddMore && (
        <p className="text-sm text-amber-600">
          Maximum de {MAX_PHOTOS} photos atteint.
        </p>
      )}

      {uploading && (
        <p className="text-sm font-semibold text-marine">Envoi en cours…</p>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* Annotator for existing photo */}
      {annotatingPhoto && (
        <div className="fixed inset-0 z-50">
          <PhotoAnnotator
            // Une photo en attente n'existe que dans son aperçu local.
            imageUrl={resoudreApercu ? resoudreApercu(annotatingPhoto) : annotatingPhoto}
            onSave={handleExistingAnnotateSave}
            onCancel={() => setAnnotatingPhoto(null)}
          />
        </div>
      )}
    </div>
  );
}
