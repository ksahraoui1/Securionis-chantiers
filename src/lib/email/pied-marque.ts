import { COULEUR_MARINE, NOM_MARQUE, SIGNATURE_MARQUE } from "@/lib/marque";

/**
 * Dernière ligne de tous les emails sortants : la plateforme d'envoi, en
 * petit, sous la signature de l'entreprise. Aucun texte saisi n'y entre.
 */
export function piedMarque(): string {
  return `<p style="margin-top:28px;padding-top:12px;border-top:1px solid #d5dae1;color:#575e68;font-size:12px">Envoyé avec <strong style="color:${COULEUR_MARINE}">${NOM_MARQUE}</strong> · ${SIGNATURE_MARQUE}</p>`;
}
