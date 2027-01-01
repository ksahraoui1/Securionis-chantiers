"use client";
import { useState, useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { assertOfflineScope, OFFLINE_CHANGED_EVENT } from "@/lib/offline/scope";
import { runOfflinePreparation } from "@/lib/offline/preparations";
import { useOfflineScope } from "@/components/ui/offline-provider";
import { compressPhoto, validatePhoto } from "@/lib/utils/photo-compress";
import { MAX_PHOTOS } from "@/lib/utils/constants";
import { extractStoragePath } from "@/lib/utils/storage-path";
import { lotAccepte } from "@/lib/visites/saisie";
import { savePendingPhoto, deletePendingPhoto, getPendingPhotos } from "@/lib/offline/db";

interface UsePhotoUploadOptions { chantierId: string; visiteId: string; reponseId: string; pointId: string }
type Preview = { apercu: string; idLocal: string };
export function usePhotoUpload({ chantierId, visiteId, reponseId, pointId }: UsePhotoUploadOptions) {
  const scope = useOfflineScope();
  const [photos, setPhotos] = useState<string[]>([]);
  // La liste à jour, y compris pendant qu'un envoi est en cours : un appelant
  // qui reprend après `await` ne doit pas repartir de celle d'avant.
  const photosRef = useRef<string[]>([]);
  const majPhotos = useCallback((changer: (p: string[]) => string[]) => {
    photosRef.current = changer(photosRef.current);
    setPhotos(photosRef.current);
  }, []);
  const photosCourantes = useCallback(() => photosRef.current, []);
  const [ready, setReady] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const previewRef = useRef<Record<string, Preview>>({});
  const [nbEnAttente, setNbEnAttente] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const refresh = async () => {
      try {
        const pending = await getPendingPhotos(scope, visiteId);
        if (alive.current) setNbEnAttente(pending.filter(p => Object.values(previewRef.current).some(v => v.idLocal === p.id)).length);
      } catch { /* Le bandeau global signale les erreurs de stockage. */ }
    };
    window.addEventListener(OFFLINE_CHANGED_EVENT, refresh);
    return () => {
      alive.current = false;
      window.removeEventListener(OFFLINE_CHANGED_EVENT, refresh);
      Object.values(previewRef.current).forEach(p => URL.revokeObjectURL(p.apercu));
      previewRef.current = {};
    };
  }, [scope, visiteId]);
  const addPreview = useCallback((url: string, blob: Blob, idLocal: string) => {
    if (previewRef.current[url]) return;
    previewRef.current = { ...previewRef.current, [url]: { apercu: URL.createObjectURL(blob), idLocal } };
    setPreviews(previewRef.current);
  }, []);
  const resoudreApercu = useCallback((url: string) => previews[url]?.apercu ?? url, [previews]);

  // Toujours conserver le fichier avant de l'associer à une réponse, même en ligne.
  // Le synchroniseur ne retire cette copie qu'après l'accusé de la réponse.
  const queuePhoto = useCallback(async (blob: Blob) => {
    assertOfflineScope(scope);
    const filename = `${crypto.randomUUID()}.jpg`, id = crypto.randomUUID();
    const path = `${chantierId}/${visiteId}/${reponseId}/${filename}`;
    const { data: { publicUrl: url } } = createClient().storage.from("visite-photos").getPublicUrl(path);
    await savePendingPhoto(scope, { id, visite_id: visiteId, chantier_id: chantierId, reponse_key: reponseId, blob, filename });
    assertOfflineScope(scope);
    addPreview(url, blob, id);
    setNbEnAttente(n => n + 1);
    return url;
  }, [scope, chantierId, visiteId, reponseId, addPreview]);
  // Un fichier refusé ou en échec laisse passer les suivants.
  const ajouterPhotos = useCallback(async (fichiers: File[], onAjoutee?: () => void): Promise<string[]> => {
    setError(null);
    const { gardes, refuses } = lotAccepte(fichiers, photosRef.current.length, MAX_PHOTOS);
    let motif = refuses ? `Maximum de ${MAX_PHOTOS} photos atteint.` : "";
    let manquees = refuses;
    const ajoutees: string[] = [];
    setUploading(true);
    try {
      for (const file of gardes) {
        const invalid = validatePhoto(file);
        if (invalid) { motif = invalid; manquees++; continue; }
        try {
          const url = await runOfflinePreparation(scope, async () => queuePhoto(await compressPhoto(file)));
          majPhotos(prev => [...prev, url]);
          ajoutees.push(url);
          onAjoutee?.();
        } catch { motif = "La photo n’a pas pu être sauvegardée sur cet appareil. Réessayez."; manquees++; }
      }
    } finally { setUploading(false); }
    if (manquees) setError(fichiers.length === 1 ? motif : `${manquees} photo(s) non ajoutée(s) sur ${fichiers.length}. ${motif}`);
    return ajoutees;
  }, [scope, queuePhoto, majPhotos]);
  const removePhoto = useCallback(async (url: string) => {
    try {
      assertOfflineScope(scope);
      const preview = previewRef.current[url];
      if (preview) await deletePendingPhoto(scope, preview.idLocal);
      // Retirer la référence de la réponse ; conserver les originaux distants
      // susceptibles d'être présents dans une ancienne version de rapport.
      majPhotos(prev => prev.filter(p => p !== url));
      return true;
    } catch { setError("Impossible de retirer la photo locale."); return false; }
  }, [scope, majPhotos]);
  const replacePhoto = useCallback(async (oldUrl: string, blob: Blob): Promise<string | null> => {
    setUploading(true); setError(null);
    try {
      const url = await runOfflinePreparation(scope, () => queuePhoto(blob));
      const original = previewRef.current[oldUrl];
      if (original) await deletePendingPhoto(scope, original.idLocal);
      majPhotos(prev => prev.map(p => p === oldUrl ? url : p));
      return url;
    } catch { setError("La photo annotée n’a pas pu être sauvegardée. L’original est conservé."); return null; }
    finally { setUploading(false); }
  }, [scope, queuePhoto, majPhotos]);
  const initPhotos = useCallback(async (existing: string[]) => {
    majPhotos(() => existing);
    try {
      const pending = await getPendingPhotos(scope, visiteId);
      if (!alive.current) return;
      const restored = [...existing];
      for (const photo of pending) {
        const path = `${photo.chantier_id}/${photo.visite_id}/${photo.reponse_key}/${photo.filename}`;
        const known = existing.find(url => extractStoragePath(url, "visite-photos") === path);
        if (!known && photo.reponse_key !== reponseId && photo.reponse_key !== pointId) continue;
        const url = known ?? createClient().storage.from("visite-photos").getPublicUrl(path).data.publicUrl;
        addPreview(url, photo.blob, photo.id);
        if (!restored.includes(url)) restored.push(url);
      }
      assertOfflineScope(scope);
      if (alive.current) { setReady(true); majPhotos(() => restored); setNbEnAttente(pending.filter(p => Object.values(previewRef.current).some(v => v.idLocal === p.id)).length); }
    } catch { if (!scope.signal.aborted) setError("Impossible de reprendre les photos locales. Rechargez la page avant de modifier ce point."); }
  }, [scope, visiteId, reponseId, pointId, addPreview, majPhotos]);
  return { ready, photos, photosCourantes, resoudreApercu, nbEnAttente, uploading, error, ajouterPhotos, removePhoto, replacePhoto, initPhotos, canAddMore: photos.length < MAX_PHOTOS, photoCount: photos.length };
}
