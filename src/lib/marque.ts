/**
 * Marque de la plateforme — seul endroit du code où elle est écrite
 * (vérifié par tests/identite.test.cjs). Les entreprises clientes gardent leur
 * propre nom et leur logo, lus en base.
 */
export const NOM_MARQUE = "BTP-UP";
export const SIGNATURE_MARQUE = "La plateforme suisse du chantier";

/** Couleurs de la charte reprises dans les emails et les documents générés. */
export const COULEUR_MARINE = "#002855";
export const COULEUR_ORANGE = "#E67E22";

/** Mention portée par les documents générés (pied de page des PDF, Word). */
export const MENTION_DOCUMENT = `Établi avec ${NOM_MARQUE}`;
