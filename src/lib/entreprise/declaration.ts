import { createServiceClient } from "@/lib/supabase/server";

/** Déclaration de confidentialité en vigueur (migration 077). */
export interface Declaration { version: number; texte: string; publie_le: string }

/** `null` si rien n'est publié ; lève si la base ne répond pas. */
export async function declarationEnVigueur(): Promise<Declaration | null> {
  const { data, error } = await (await createServiceClient()).rpc("declaration_confidentialite");
  if (error) throw new Error("Déclaration de confidentialité indisponible. Réessayez plus tard.");
  return data as Declaration | null;
}

/** Pour les liens : en cas de doute, pas de lien plutôt qu'une page en erreur. */
export async function declarationPubliee(): Promise<boolean> {
  try {
    const { data, error } = await (await createServiceClient()).rpc("declaration_publiee");
    return !error && data === true;
  } catch { return false; }
}
