import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { cleAppelant, TROP } from "@/lib/entreprise/inscription";

/**
 * Contrat publié, désigné par son empreinte : la personne lit exactement la
 * version qu'elle accepte. Route publique, sans donnée personnelle ; l'empreinte
 * n'est communiquée qu'avec un lien d'inscription ou dans une session.
 */
export async function GET(request: Request) {
  if (!(await checkRateLimit(`contrat:${cleAppelant(request)}`, 30, 60 * 60 * 1000))) return TROP();
  const empreinte = new URL(request.url).searchParams.get("empreinte") ?? "";
  if (!/^[0-9a-f]{64}$/.test(empreinte)) return NextResponse.json({ error: "Contrat introuvable." }, { status: 404 });
  const { data, error } = await (await createServiceClient()).rpc("lire_contrat", { p_empreinte: empreinte });
  if (error) {
    console.error("Lecture du contrat :", error.message);
    return NextResponse.json({ error: "Contrat indisponible. Réessayez plus tard." }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "Contrat introuvable." }, { status: 404 });
  return new NextResponse(new Uint8Array(Buffer.from(data.fichier, "base64")), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="contrat-traitement-donnees-v${Number(data.version)}.pdf"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
