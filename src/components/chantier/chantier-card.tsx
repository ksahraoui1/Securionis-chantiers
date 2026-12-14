import Link from "next/link";
import type { Tables } from "@/types/database";
import { SigneEtat } from "@/components/ui/signe-etat";

interface ChantierCardProps {
  chantier: Tables<"chantiers">;
  visiteCount: number;
  ecartCount: number;
}

export function ChantierCard({
  chantier,
  visiteCount,
  ecartCount,
}: ChantierCardProps) {
  return (
    <Link
      href={`/chantiers/${chantier.id}`}
      className="block h-full bg-white rounded-lg border border-trait p-4 hover:border-marine transition-colors"
    >
      {chantier.nom && (
        <h3 className="text-[17px] font-bold text-marine">{chantier.nom}</h3>
      )}
      <p className={`${chantier.nom ? "text-sm text-gray-600" : "font-semibold text-gray-900"} mb-1`}>{chantier.adresse}</p>
      <p className="text-sm text-gray-600 mb-3 line-clamp-3">{chantier.nature_travaux}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-medium text-gray-600 tabular-nums">
        <span>
          {visiteCount} visite{visiteCount !== 1 ? "s" : ""}
        </span>
        {ecartCount > 0 && (
          <span className="inline-flex items-center gap-1.5 text-red-700 font-bold">
            <SigneEtat etat="non_conforme" taille={14} />
            {ecartCount} non-conformité{ecartCount !== 1 ? "s" : ""} ouverte{ecartCount !== 1 ? "s" : ""}
          </span>
        )}
      </div>
    </Link>
  );
}
