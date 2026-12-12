import { escapeHtml } from "@/lib/utils/security";

const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

/**
 * Première ligne des envois : la boîte d'expédition n'est pas relevée, la
 * réponse va au contact de l'entreprise qui écrit (page « Entreprise »).
 * Ne jamais y remettre une adresse en dur : elle partirait chez les clients
 * de toutes les entreprises.
 */
export function avertissementReponse(contact: string | null | undefined): string {
  const adresse = contact?.trim() ?? "";
  return `<p><strong>Merci de ne pas répondre à cet email.${EMAIL.test(adresse) ? ` Pour nous écrire : ${escapeHtml(adresse)}` : ""}</strong></p>`;
}
