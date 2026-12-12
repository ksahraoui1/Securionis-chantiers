import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

const JETON = /^[A-Za-z0-9_-]{43}$/;

export function nouveauJeton(): { jeton: string; hash: string } {
  const jeton = randomBytes(32).toString("base64url");
  return { jeton, hash: empreinte(jeton) };
}

/** Seule l'empreinte est conservée en base : un vol de la table n'ouvre rien. */
export function empreinte(valeur: string): string {
  return createHash("sha256").update(valeur).digest("hex");
}

export function jetonValide(valeur: unknown): valeur is string {
  return typeof valeur === "string" && JETON.test(valeur);
}

/**
 * Clé de quota de l'appelant. Le serveur n'accepte que Cloudflare, qui pose
 * `cf-connecting-ip` ; l'adresse est hachée avant d'atteindre la base.
 */
export function cleAppelant(request: Request): string {
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? "inconnue";
  return empreinte(`inscription:${ip}`).slice(0, 32);
}

/** Texte saisi sur une ligne : espaces réduits, caractères de contrôle et chevrons refusés. */
export function ligne(valeur: unknown, min: number, max: number): string | null {
  if (typeof valeur !== "string") return null;
  const texte = valeur.trim().replace(/ +/g, " ");
  return texte.length >= min && texte.length <= max && !/[\p{Cc}<>]/u.test(texte) ? texte : null;
}

export async function lireCorps(request: Request): Promise<Record<string, unknown> | null> {
  const texte = await request.text().catch(() => "");
  if (!texte || texte.length > 4096) return null;
  try {
    const corps: unknown = JSON.parse(texte);
    return corps && typeof corps === "object" && !Array.isArray(corps) ? corps as Record<string, unknown> : null;
  } catch { return null; }
}

export const LIEN_INVALIDE = () => NextResponse.json(
  { error: "Ce lien n'est plus valable. Recommencez l'inscription pour en recevoir un nouveau." }, { status: 410 },
);
export const FERMEES = () => NextResponse.json(
  { error: "Les inscriptions sont fermées pour le moment." }, { status: 403 },
);
export const CONTRAT_CHANGE = () => NextResponse.json(
  { error: "Le contrat a été mis à jour. Rechargez la page, lisez la nouvelle version puis acceptez-la." }, { status: 409 },
);
export const TROP = () => NextResponse.json(
  { error: "Trop de demandes. Réessayez plus tard." }, { status: 429 },
);

/** Fermé en cas de doute : base indisponible ou migration absente. */
export async function inscriptionsOuvertes(): Promise<boolean> {
  try {
    const { data, error } = await (await createServiceClient()).rpc("inscriptions_ouvertes");
    return !error && data === true;
  } catch { return false; }
}
