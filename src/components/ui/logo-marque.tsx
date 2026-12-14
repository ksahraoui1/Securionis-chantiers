import { NOM_MARQUE } from "@/lib/marque";

/**
 * Logo de la marque, horizontal : icône puis wordmark, tirés du PNG de la charte
 * (docs/, fichier Logo). Largeur ≥ 120 px (taille minimale web de la
 * charte), aucun effet, aucune déformation.
 */
export function LogoMarque({ hauteur = 40 }: { hauteur?: number }) {
  const icone = hauteur;
  const mot = Math.round(hauteur * 0.5);
  return (
    <span className="flex items-center gap-2" title={NOM_MARQUE}>
      {/* eslint-disable-next-line @next/next/no-img-element -- image locale, dimensions fixées */}
      <img src="/marque/icone.png" alt="" width={Math.round((icone * 419) / 312)} height={icone} />
      {/* eslint-disable-next-line @next/next/no-img-element -- image locale, dimensions fixées */}
      <img src="/marque/mot.png" alt={NOM_MARQUE} width={Math.round((mot * 421) / 78)} height={mot} />
    </span>
  );
}
