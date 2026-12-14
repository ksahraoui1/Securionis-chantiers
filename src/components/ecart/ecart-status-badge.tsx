import { LABELS_STATUT_ECART } from "@/lib/utils/constants";
import { SigneEtat, type Etat } from "@/components/ui/signe-etat";

// Le statut d'une NC reprend les panneaux de la checklist : ouverte = panneau
// d'interdiction, en correction = avertissement, à vérifier = case vide (rien
// n'est encore constaté), corrigée = conforme.
const STYLES: Record<string, { classe: string; signe: Etat }> = {
  ouvert: { classe: "bg-red-50 text-red-800 border-red-200", signe: "non_conforme" },
  en_cours_correction: { classe: "bg-amber-50 text-amber-900 border-amber-200", signe: "remarques" },
  a_verifier: { classe: "bg-blue-50 text-marine border-blue-200", signe: "vide" },
  corrige: { classe: "bg-green-50 text-green-800 border-green-200", signe: "conforme" },
};

interface EcartStatusBadgeProps {
  statut: string;
}

export function EcartStatusBadge({ statut }: EcartStatusBadgeProps) {
  const style = STYLES[statut];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[13px] font-semibold whitespace-nowrap ${
        style?.classe ?? "bg-gray-100 text-gray-800 border-gray-200"
      }`}
    >
      {style && <SigneEtat etat={style.signe} taille={14} />}
      {LABELS_STATUT_ECART[statut] ?? statut}
    </span>
  );
}
