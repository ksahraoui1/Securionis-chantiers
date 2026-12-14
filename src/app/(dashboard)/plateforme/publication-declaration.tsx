"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { TexteDeclaration } from "@/components/confidentialite/texte-declaration";
import { TAILLE_MAX_DECLARATION, verifierDeclaration } from "@/lib/confidentialite";

const BOUTON = "min-h-touch px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50";

export function PublicationDeclaration({ declaration }: { declaration: { version: number; publie_le: string } | null }) {
  const router = useRouter();
  const [texte, setTexte] = useState<string | null>(null);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [essai, setEssai] = useState(0);

  async function choisir(fichier: File | undefined) {
    setTexte(null);
    setErreurs([]);
    if (!fichier) return;
    if (fichier.size > TAILLE_MAX_DECLARATION * 4) return setErreurs(["Le fichier est trop volumineux."]);
    const contenu = await fichier.text().catch(() => null);
    if (contenu === null) return setErreurs(["Fichier illisible."]);
    const constats = verifierDeclaration(contenu);
    setErreurs(constats);
    if (!constats.length) setTexte(contenu);
  }
  function fermer() { setTexte(null); setEssai((n) => n + 1); }
  async function publier() {
    setEnvoi(true);
    try {
      const reponse = await fetch("/api/plateforme/declaration", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texte }) });
      if (!reponse.ok) throw new Error((await reponse.json().catch(() => null))?.error ?? `Erreur ${reponse.status}`);
    } catch (err) {
      setErreurs([err instanceof Error ? err.message : "Publication impossible."]);
    } finally {
      router.refresh();
      setEnvoi(false);
      fermer();
    }
  }

  return (
    <section className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
      <h2 className="font-semibold text-marine">Déclaration de confidentialité</h2>
      {declaration ? (
        <div className="text-sm text-gray-600">
          <p>Version {declaration.version}, publiée le {new Date(declaration.publie_le).toLocaleDateString("fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Zurich" })}.</p>
          <a href="/confidentialite" target="_blank" rel="noopener" className="inline-flex items-center min-h-touch text-blue-600 hover:underline">Consulter la page</a>
        </div>
      ) : <p className="text-sm text-amber-800">Rien n&apos;est publié : le lien « Confidentialité » n&apos;apparaît nulle part. Publiez-la avant d&apos;ouvrir les inscriptions.</p>}
      <div>
        <label htmlFor="declaration" className="block text-sm text-gray-700 mb-1">{declaration ? "Nouvelle version" : "Texte validé"} (document exporté en Markdown, .md)</label>
        <input id="declaration" key={essai} type="file" accept=".md,text/markdown,text/plain" disabled={envoi} onChange={(e) => void choisir(e.target.files?.[0])}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 min-h-touch text-sm" />
      </div>
      {erreurs.length > 0 && <ul role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg p-3 space-y-1">{erreurs.map((e) => <li key={e} className="break-words">{e}</li>)}</ul>}

      <Modal isOpen={texte !== null} onClose={fermer} title="Publier cette déclaration ?">
        <p className="text-sm text-gray-700">
          Elle sera visible aussitôt, sans compte. Une version publiée ne peut être ni modifiée ni retirée, seulement remplacée par une suivante.
          {declaration ? " Prévenez vous-même les administrateurs des entreprises d'un changement important." : ""}
        </p>
        <div tabIndex={0} role="region" aria-label="Aperçu de la déclaration" className="mt-4 max-h-[45dvh] overflow-y-auto rounded-lg border border-gray-200 p-4">
          {texte !== null && <TexteDeclaration texte={texte} apercu />}
        </div>
        <div className="flex flex-wrap gap-3 mt-4">
          <button type="button" onClick={fermer} className={`${BOUTON} border border-gray-300 text-gray-700 hover:bg-gray-50`}>Annuler</button>
          <button type="button" disabled={envoi} onClick={publier} className={`${BOUTON} bg-up text-nuit hover:bg-amber-400 font-bold`}>{envoi ? "En cours…" : "Publier"}</button>
        </div>
      </Modal>
    </section>
  );
}
