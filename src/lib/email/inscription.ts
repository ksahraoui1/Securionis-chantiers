import { Resend } from "resend";
import { getAppUrl, getResendApiKey, getResendFromEmail } from "@/lib/env";
import { piedMarque } from "@/lib/email/pied-marque";
import { NOM_MARQUE } from "@/lib/marque";

/**
 * Emails d'inscription. Ils partent vers une adresse saisie par un inconnu :
 * aucun texte saisi n'y figure, sans quoi le formulaire servirait à diffuser un
 * message depuis le domaine vérifié.
 */
async function envoyer(to: string, subject: string, html: string): Promise<void> {
  const result = await new Resend(getResendApiKey()).emails.send({
    from: `${NOM_MARQUE} <${getResendFromEmail()}>`, to: [to], subject, html: `${html}${piedMarque()}`,
  });
  if (result.error) throw new Error(`Resend a refusé l'envoi : ${result.error.message}`);
}

export async function envoyerConfirmationInscription(to: string, jeton: string): Promise<void> {
  // Fragment, et non paramètre : le jeton n'atteint ni les journaux ni l'en-tête Referer.
  const lien = `${getAppUrl()}/inscription/confirmer#jeton=${jeton}`;
  await envoyer(to, "Confirmez l'inscription de votre entreprise", `
    <p>Bonjour,</p>
    <p>Une inscription à ${NOM_MARQUE} a été demandée avec cette adresse. Pour choisir votre mot de passe et ouvrir votre espace :</p>
    <p><a href="${lien}">Confirmer l'inscription</a></p>
    <p>Ce lien est valable 24 heures. Si vous n'avez rien demandé, ignorez ce message : aucun compte n'est créé.</p>`);
}

export async function envoyerCompteExistant(to: string): Promise<void> {
  await envoyer(to, `Vous avez déjà un compte ${NOM_MARQUE}`, `
    <p>Bonjour,</p>
    <p>Une inscription a été demandée avec cette adresse, qui possède déjà un compte. Rien n'a été modifié.</p>
    <p><a href="${getAppUrl()}/login">Se connecter</a> — « Mot de passe oublié ? » permet d'en choisir un nouveau.</p>
    <p>Si vous n'avez rien demandé, ignorez ce message.</p>`);
}
