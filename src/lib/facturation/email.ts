// E-mails de la facturation : facture au client (PDF joint, réponse vers
// l'adresse de facturation) et récapitulatif de génération à l'administrateur.
// Aucune donnée bancaire dans les messages ni dans les journaux.
import { Resend } from "resend";
import { getAppUrl, getResendApiKey, getResendFromEmail } from "@/lib/env";
import { escapeHtml } from "@/lib/utils/security";
import { formatDate, formatMontant, libellePeriode } from "@/lib/facturation/format";
import type { ResultatGeneration } from "@/lib/facturation/donnees";
import { piedMarque } from "@/lib/email/pied-marque";

const EMAIL_VALIDE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailValide(adresse: string | null | undefined): adresse is string {
  return !!adresse && adresse.length <= 254 && EMAIL_VALIDE.test(adresse) && !/[\r\n]/.test(adresse);
}

async function envoyer(message: Parameters<Resend["emails"]["send"]>[0]): Promise<void> {
  const result = await new Resend(getResendApiKey()).emails.send(message);
  // Resend ne lève pas : l'erreur est dans le résultat.
  if (result.error) throw new Error(`Resend a refusé l'envoi : ${result.error.message}`);
}

export async function envoyerFacture(options: {
  destinataire: string;
  repondreA: string | null;
  emetteur: string;
  numero: string;
  dateFacture: string;
  montant: number;
  pdf: Buffer;
}): Promise<void> {
  if (!emailValide(options.destinataire)) throw new Error("Adresse de facturation invalide.");
  const corps = `
    <p>Bonjour,</p>
    <p>Veuillez trouver ci-joint la facture <strong>${escapeHtml(options.numero)}</strong> du ${escapeHtml(formatDate(options.dateFacture))},
    d'un montant de CHF ${escapeHtml(formatMontant(options.montant))}. La QR-facture figure en dernière page.</p>
    <p>Merci pour votre confiance.</p>
    <p>Cordialement,<br>${escapeHtml(options.emetteur)}</p>
    ${piedMarque()}`;
  await envoyer({
    from: getResendFromEmail(),
    to: [options.destinataire],
    ...(emailValide(options.repondreA) ? { replyTo: options.repondreA } : {}),
    subject: `Facture ${options.numero} — ${options.emetteur}`,
    html: corps,
    attachments: [{ filename: `facture_${options.numero}.pdf`, content: options.pdf }],
  });
}

export async function envoyerRecapitulatif(destinataire: string, resultat: ResultatGeneration, declencheur: string): Promise<void> {
  if (!emailValide(destinataire)) return;
  const lignes = resultat.creees.map((c) => `<tr><td>${escapeHtml(c.client)}</td><td style="text-align:right">${escapeHtml(formatMontant(c.total))}</td><td>${c.alertes.length ? "⚠ à vérifier" : ""}</td></tr>`).join("");
  const total = resultat.creees.reduce((s, c) => s + Math.round(c.total * 100), 0) / 100;
  const sansClient = resultat.sansClient.length
    ? `<p><strong>Dossiers sans client, non facturés :</strong> ${resultat.sansClient.map((s) => `${escapeHtml(s.libelle)} (${s.visites} visite(s))`).join(", ")}</p>` : "";
  const erreurs = resultat.erreurs.length
    ? `<p style="color:#b91c1c"><strong>Erreurs :</strong> ${resultat.erreurs.map((e) => `${escapeHtml(e.client)} : ${escapeHtml(e.message)}`).join(" ; ")}</p>` : "";
  await envoyer({
    from: getResendFromEmail(),
    to: [destinataire],
    subject: `Facturation ${libellePeriode(resultat.periode)} : ${resultat.creees.length} brouillon(s) à valider`,
    html: `
      <p>Génération ${escapeHtml(declencheur)} des factures de <strong>${escapeHtml(libellePeriode(resultat.periode))}</strong>.</p>
      <p>${resultat.creees.length} brouillon(s) créé(s), total CHF ${escapeHtml(formatMontant(total))}.
      ${resultat.existantes.length ? `${resultat.existantes.length} facture(s) existaient déjà pour ce mois.` : ""}</p>
      ${lignes ? `<table cellpadding="4" style="border-collapse:collapse">${lignes}</table>` : ""}
      ${sansClient}${erreurs}
      <p><a href="${escapeHtml(getAppUrl())}/admin/facturation">Revoir et valider les brouillons</a></p>
      ${piedMarque()}`,
  });
}
