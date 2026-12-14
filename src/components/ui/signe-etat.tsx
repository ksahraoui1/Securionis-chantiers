/**
 * Panneaux d'état — la signature du monde « Signalisation de chantier ».
 *
 * L'état d'un constat se lit par sa FORME avant sa couleur, comme un panneau
 * de sécurité : lisible en plein soleil, et pour un daltonien. Les quatre
 * formes ne changent jamais de sens d'un écran à l'autre ; ajouter une forme
 * ou en détourner une casse le code.
 *
 *   conforme        carré vert coché
 *   non_conforme    cercle rouge barré (interdiction)
 *   remarques       triangle orange avec point d'exclamation (avertissement)
 *   pas_necessaire  carré gris barré d'un trait
 *   vide            carré au trait, sans réponse
 */
export type Etat = "conforme" | "non_conforme" | "remarques" | "pas_necessaire" | "vide";

const LIBELLES: Record<Etat, string> = {
  conforme: "Conforme",
  non_conforme: "Non-conforme",
  remarques: "Remarques",
  pas_necessaire: "Pas nécessaire",
  vide: "Sans réponse",
};

export function libelleEtat(etat: Etat) {
  return LIBELLES[etat];
}

/** Normalise une valeur de réponse en état affichable. */
export function etatDeValeur(valeur: string | null | undefined): Etat {
  return valeur === "conforme" || valeur === "non_conforme" || valeur === "remarques" || valeur === "pas_necessaire" ? valeur : "vide";
}

interface SigneEtatProps {
  etat: Etat;
  /** Côté en pixels. */
  taille?: number;
  /** Sur fond marine : le carré vide et le trait passent en clair. */
  surFonce?: boolean;
  /** Donne un nom accessible ; à omettre quand un libellé visible accompagne le signe. */
  titre?: string;
  className?: string;
}

export function SigneEtat({ etat, taille = 20, surFonce = false, titre, className }: SigneEtatProps) {
  const a11y = titre ? { role: "img", "aria-label": titre } : { "aria-hidden": true as const };
  const vide = surFonce ? "#8FA6C6" : "#8A929C";
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" className={`shrink-0 ${className ?? ""}`} {...a11y}>
      {etat === "conforme" && (
        <>
          <rect x="1" y="1" width="22" height="22" rx="3" fill="#2E7D32" />
          <path d="M6.5 12.5l3.6 3.6 7.4-8" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {etat === "non_conforme" && (
        <>
          <circle cx="12" cy="12" r="9.2" fill="#fff" stroke="#B41E1E" strokeWidth="3.6" />
          <path d="M5.6 18.4L18.4 5.6" stroke="#B41E1E" strokeWidth="3.6" />
        </>
      )}
      {etat === "remarques" && (
        <>
          <path d="M12 1.8L23 21.6H1z" fill="#E67E22" strokeLinejoin="round" />
          <path d="M12 8.4v6.2" stroke="#001428" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="12" cy="18.1" r="1.45" fill="#001428" />
        </>
      )}
      {etat === "pas_necessaire" && (
        <>
          <rect x="2" y="2" width="20" height="20" rx="3" fill="none" stroke={surFonce ? "#C9D4E5" : "#575E68"} strokeWidth="2.6" />
          <path d="M7 12h10" stroke={surFonce ? "#C9D4E5" : "#575E68"} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {etat === "vide" && <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="none" stroke={vide} strokeWidth="2" />}
    </svg>
  );
}
