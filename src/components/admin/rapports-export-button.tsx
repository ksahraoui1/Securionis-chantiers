import { Download } from "lucide-react";

/**
 * Simple lien : le navigateur télécharge l'archive au fil de l'eau et affiche
 * sa progression. Un refus (droits, quota) s'affiche en texte dans l'onglet.
 */
export function RapportsExportButton() {
  return (
    <div className="space-y-3">
      <a
        href="/api/rapports/export"
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
      >
        <Download className="h-4 w-4" />
        Télécharger tous les rapports (ZIP)
      </a>
      <p className="text-xs text-gray-600">
        Exporte tous les rapports de tous les chantiers et visites. Le téléchargement démarre tout de suite et peut durer quelques minutes.
      </p>
    </div>
  );
}
