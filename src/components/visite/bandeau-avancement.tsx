import type { Ref } from "react";
import { SigneEtat, type Etat } from "@/components/ui/signe-etat";

interface BandeauAvancementProps {
  /** Un état par point, dans l'ordre de la visite. */
  etats: Etat[];
  /** État d'enregistrement ; `alerte` le signale d'un panneau d'avertissement. */
  sauvegarde: { texte: string; alerte: boolean } | null;
  ref?: Ref<HTMLDivElement>;
  filtreActif: boolean;
  onFiltre: () => void;
  /** `null` quand tous les points ont leur réponse. */
  onSuivant: (() => void) | null;
}

/**
 * Bandeau marine collé sous la barre de navigation : une rangée de panneaux
 * d'état (un par point) et le compteur de points répondus. L'inspecteur voit
 * où il en est sans faire défiler la checklist.
 */
export function BandeauAvancement({ etats, sauvegarde, ref, filtreActif, onFiltre, onSuivant }: BandeauAvancementProps) {
  const repondus = etats.filter((e) => e !== "vide").length;
  return (
    <div ref={ref} className="sticky top-[var(--h-nav,4rem)] z-10 -mx-4 sm:mx-0 bg-marine text-white sm:rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-1 min-w-0" aria-hidden>
        {etats.map((etat, i) => (
          <SigneEtat key={i} etat={etat} taille={16} surFonce />
        ))}
      </div>
      <p className="text-[15px] font-bold whitespace-nowrap tabular-nums">
        {repondus} / {etats.length}
        <span className="sr-only"> points répondus</span>
        <span aria-hidden className="ml-1 text-[13px] font-medium text-blue-100">répondus</span>
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onFiltre}
          aria-pressed={filtreActif}
          className={`min-h-touch px-3 rounded-lg border border-white text-sm font-semibold ${filtreActif ? "bg-white text-marine" : "text-white"}`}
        >
          À traiter
        </button>
        <button
          type="button"
          onClick={onSuivant ?? undefined}
          disabled={!onSuivant}
          className="min-h-touch px-3 rounded-lg border border-white text-sm font-semibold text-white disabled:opacity-50"
        >
          Point suivant
        </button>
      </div>
      {sauvegarde && (
        <p role="status" className="ml-auto inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-[13px] font-semibold text-marine">
          {sauvegarde.alerte && <SigneEtat etat="remarques" taille={14} />}
          {sauvegarde.texte}
        </p>
      )}
    </div>
  );
}
