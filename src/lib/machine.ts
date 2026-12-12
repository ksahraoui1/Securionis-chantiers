import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getFacturationCronSecret } from "@/lib/env";

function empreinte(valeur: string): Buffer {
  return createHash("sha256").update(valeur).digest();
}

/** Une seule adresse, de la machine ou du réseau Docker. */
const LOCALE = /^(?:::1|(?:::ffff:)?(?:127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+))$/;

/**
 * Garde des routes appelées par une minuterie du serveur, directement sur le
 * conteneur (127.0.0.1). Refusées :
 * - sans le secret partagé (comparaison à temps constant) ;
 * - pour toute requête passée par Cloudflare ou nginx, qui ajoutent leurs
 *   en-têtes : ces routes ne sont pas destinées à Internet.
 *
 * `x-forwarded-for` seul ne suffit pas à refuser : Next.js le pose lui-même,
 * avec l'adresse de la connexion, quand la requête n'en porte pas.
 */
export function refuserSiPasMachine(request: Request): NextResponse | null {
  const secret = getFacturationCronSecret();
  const fourni = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeEqual(empreinte(fourni), empreinte(secret))) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }
  const origine = request.headers.get("x-forwarded-for");
  if (request.headers.has("cf-connecting-ip") || request.headers.has("x-real-ip") || (origine !== null && !LOCALE.test(origine))) {
    return NextResponse.json({ error: "Appel local uniquement." }, { status: 403 });
  }
  return null;
}
