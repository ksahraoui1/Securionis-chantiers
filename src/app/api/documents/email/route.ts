import { requireApiUser } from "@/lib/supabase/require-api-user";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Resend } from "resend";
import { getResendApiKey, getResendFromEmail } from "@/lib/env";
import { avertissementReponse } from "@/lib/email/avertissement";
import { checkRateLimit } from "@/lib/rate-limit";
import { refuserSiQuotaEmails } from "@/lib/entreprise/quota-emails";
import { escapeHtml, isAllowedSupabaseUrl, getUserRole } from "@/lib/utils/security";
import { getLimits } from "@/lib/roles/limites";
import { signerUrl } from "@/lib/utils/url-signee";
import { piedMarque } from "@/lib/email/pied-marque";
import { NOM_MARQUE } from "@/lib/marque";

/**
 * POST /api/documents/email
 * Body: { documentId: string, to: string, subject?: string }
 *
 * Envoie un document de la base documentaire par email (pièce jointe).
 *
 * ⚠️ Cette route fait partir un message depuis le **domaine vérifié** de
 * l'entreprise, vers une adresse fournie par l'appelant, avec un objet qu'il
 * rédige. Elle était la seule des six routes d'email et de PDF à ne pas
 * vérifier le rôle (constat APP-01, audit du 4 septembre 2026) : un compte
 * « invité » créé par l'inscription publique disposait donc d'un support de
 * hameçonnage passant SPF et DKIM, et chaque signalement abîme la réputation
 * d'envoi dont dépendent les rapports d'inspection.
 *
 * Deux garde-fous depuis : le rôle est vérifié comme ailleurs, et le débit est
 * compté **aussi par adresse de destination** — sans quoi la limite par compte
 * ne vaut rien, les comptes étant gratuits et sans limite de nombre.
 */

/** Envois autorisés vers une même adresse, tous comptes confondus. */
const MAX_PAR_DESTINATION = 5;
export async function POST(request: Request) {
  const supabase = await createClient();

  const { user, response: authResponse } = await requireApiUser(supabase);
  if (authResponse) return authResponse;

  // Vérification du rôle, comme sur les cinq autres routes d'email et de PDF.
  const role = await getUserRole(supabase, user.id);
  if (!getLimits(role ?? "invité").canSendEmail) {
    return NextResponse.json(
      { error: "L'envoi de documents par email n'est pas autorisé pour votre rôle." },
      { status: 403 },
    );
  }

  // Rate limit: 20 emails par heure
  if (!(await checkRateLimit(`doc-email:${user.id}`, 20, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Trop de requêtes. Réessayez plus tard." }, { status: 429 });
  }

  const { documentId, to, subject } = await request.json();

  if (!documentId || !to?.trim()) {
    return NextResponse.json({ error: "documentId et to sont requis" }, { status: 400 });
  }

  // Validate email
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return NextResponse.json({ error: "Adresse email invalide" }, { status: 400 });
  }

  // Débit par destination, tous comptes confondus. La clé est normalisée pour
  // qu'une variation de casse ou d'espaces ne remette pas le compteur à zéro ;
  // la validation ci-dessus la borne en longueur et en jeu de caractères.
  const destination = to.trim().toLowerCase();
  if (!(await checkRateLimit(`doc-email-dest:${destination}`, MAX_PAR_DESTINATION, 60 * 60 * 1000))) {
    return NextResponse.json(
      { error: "Trop d'envois vers cette adresse. Réessayez plus tard." },
      { status: 429 },
    );
  }

  // Protection email header injection
  if (subject && /[\r\n]/.test(subject)) {
    return NextResponse.json({ error: "Sujet invalide" }, { status: 400 });
  }

  // Load document
  const { data: doc, error: docError } = await supabase
    .from("base_documentaire")
    .select("*")
    .eq("id", documentId)
    .single();

  if (docError || !doc) {
    return NextResponse.json({ error: "Document introuvable" }, { status: 404 });
  }

  try {
    // SSRF protection: whitelist stricte du hostname Supabase
    if (!isAllowedSupabaseUrl(doc.fichier_url)) {
      return NextResponse.json({ error: "URL non autorisée" }, { status: 400 });
    }

    // Download file avec limite de taille (50 Mo)
    // Le bucket est privé (SEC-03) : l'URL stockée n'est plus résolvable telle
    // quelle, il faut la signer. La whitelist ci-dessus reste satisfaite,
    // l'URL signée porte le même hôte.
    const MAX_FILE_SIZE = 50 * 1024 * 1024;
    const urlSignee = await signerUrl(supabase, doc.fichier_url);
    if (!urlSignee) {
      return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });
    }
    const fileRes = await fetch(urlSignee, { signal: AbortSignal.timeout(30000) });
    if (!fileRes.ok) throw new Error("Impossible de télécharger le fichier");

    const fileContentLength = parseInt(fileRes.headers.get("content-length") ?? "0", 10);
    if (fileContentLength > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "Fichier trop volumineux" }, { status: 400 });
    }

    const fileArrayBuffer = await fileRes.arrayBuffer();
    if (fileArrayBuffer.byteLength > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "Fichier trop volumineux" }, { status: 400 });
    }
    const fileBuffer = Buffer.from(fileArrayBuffer);
    const quota = await refuserSiQuotaEmails(user.id, 1);
    if (quota) return quota;

    // Load sender profile + enterprise info
    const { data: profile } = await supabase
      .from("profiles")
      .select("nom, entreprise_id")
      .eq("id", user.id)
      .single();

    let entrepriseNom = "";
    let entrepriseEmail: string | null = null;
    if (profile?.entreprise_id) {
      const { data: ent } = await supabase
        .from("entreprises")
        .select("nom, email")
        .eq("id", profile.entreprise_id)
        .single();
      if (ent) {
        entrepriseNom = ent.nom;
        entrepriseEmail = ent.email;
      }
    }

    const rawName = profile?.nom ?? NOM_MARQUE;
    // Nettoyer le nom d'expéditeur (pas de caractères spéciaux email)
    const senderName = rawName.replace(/[<>"'\r\n]/g, "").trim() || NOM_MARQUE;

    const resend = new Resend(getResendApiKey());

    const result = await resend.emails.send({
      from: `${senderName} <${getResendFromEmail()}>`,
      to: [to.trim()],
      subject: subject?.trim() || `Document : ${doc.titre}`,
      html: `
        ${avertissementReponse(entrepriseEmail)}
        <p>Bonjour,</p>
        <p>Veuillez trouver ci-joint le document : <strong>${escapeHtml(doc.titre)}</strong></p>
        ${doc.description ? `<p>${escapeHtml(doc.description)}</p>` : ""}
        ${doc.reference ? `<p><em>Référence : ${escapeHtml(doc.reference)}</em></p>` : ""}
        <br>
        <p>Cordialement,<br>${escapeHtml(senderName)}${entrepriseNom ? `<br>${escapeHtml(entrepriseNom)}` : ""}</p>
        ${piedMarque()}
      `,
      attachments: [
        {
          filename: doc.fichier_nom,
          content: fileBuffer,
        },
      ],
    });

    if (result.error) {
      console.error("Resend error:", result.error);
      return NextResponse.json(
        { error: `Resend a refusé l'envoi : ${result.error.message}` },
        { status: 502 },
      );
    }

    return NextResponse.json({ success: true, id: result.data?.id });
  } catch (err) {
    console.error("Document email error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur lors de l'envoi de l'email" },
      { status: 500 }
    );
  }
}
