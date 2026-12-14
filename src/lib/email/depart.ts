import { Resend } from "resend";
import { getAppUrl, getResendApiKey, getResendFromEmail } from "@/lib/env";
import { escapeHtml } from "@/lib/utils/security";
import { piedMarque } from "@/lib/email/pied-marque";
import { NOM_MARQUE } from "@/lib/marque";

export type TypeAvis = "annonce" | "proprietaire_informe" | "avertissement" | "proprietaire_sollicite";
export interface Avis { entreprise_id: string; nom: string; type: TypeAvis; le: string; adresses: string[] }

export const dateLongue = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" });

async function envoyer(to: string[], subject: string, html: string): Promise<void> {
  const result = await new Resend(getResendApiKey()).emails.send({
    from: `${NOM_MARQUE} <${getResendFromEmail()}>`, to, subject, html: `<p>Bonjour,</p>${html}${piedMarque()}`,
  });
  if (result.error) throw new Error(`Resend a refusé l'envoi : ${result.error.message}`);
}

export async function envoyerAvis({ nom, type, le, adresses }: Avis): Promise<void> {
  const entreprise = `<strong>${escapeHtml(nom)}</strong>`;
  const jour = dateLongue(le);
  const export_ = `<p><a href="${getAppUrl()}/admin/depart">Télécharger les données ou annuler le départ</a></p>`;
  const plateforme = `<p><a href="${getAppUrl()}/plateforme">Ouvrir la Plateforme</a></p>`;
  switch (type) {
    case "annonce":
      return envoyer(adresses, "Départ de votre entreprise enregistré", `
        <p>Le départ de ${entreprise} de ${NOM_MARQUE} est enregistré. Ses données sont désormais en lecture seule : vous pouvez tout consulter et tout télécharger, mais plus rien modifier.</p>
        <p>Elles seront supprimées définitivement à partir du <strong>${jour}</strong>. Un rappel vous sera envoyé au moins quinze jours avant.</p>${export_}`);
    case "avertissement":
      return envoyer(adresses, `Vos données seront supprimées à partir du ${jour}`, `
        <p>Les données de ${entreprise} dans ${NOM_MARQUE} seront supprimées définitivement à partir du <strong>${jour}</strong> : chantiers, visites, rapports, photos, documents et comptes.</p>
        <p>Si ce n'est pas fait, téléchargez-les avant cette date. Après la suppression, elles ne pourront plus être récupérées.</p>${export_}`);
    case "proprietaire_informe":
      return envoyer(adresses, "Une entreprise a annoncé son départ", `
        <p>Le départ de ${entreprise} est enregistré. Suppression possible à partir du ${jour}, sur votre confirmation.</p>${plateforme}`);
    case "proprietaire_sollicite":
      return envoyer(adresses, "Une suppression attend votre confirmation", `
        <p>Le délai de ${entreprise} est écoulé et l'entreprise a été avertie. Rien ne sera supprimé sans votre confirmation.</p>${plateforme}`);
  }
}

export async function envoyerSuppressionFaite(adresses: string[], nom: string): Promise<void> {
  await envoyer(adresses, "Vos données ont été supprimées", `
    <p>Les données et les comptes de <strong>${escapeHtml(nom)}</strong> ont été supprimés de ${NOM_MARQUE}.</p>
    <p>Des sauvegardes techniques peuvent subsister quelques jours avant leur effacement automatique.</p>`);
}
