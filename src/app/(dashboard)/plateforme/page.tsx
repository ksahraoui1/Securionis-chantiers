import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PlateformeEntreprises, type Depart, type EtatPlateforme } from "./plateforme-entreprises";

export const metadata = { title: "Plateforme" };

export default async function PagePlateforme() {
  const supabase = await createClient();
  const { data: autorise } = await supabase.rpc("est_superutilisateur");
  if (autorise !== true) notFound();
  const [{ data, error }, departs] = await Promise.all([supabase.rpc("plateforme_etat"), supabase.rpc("plateforme_departs")]);
  if (error || !data || departs.error) throw new Error("Liste des entreprises indisponible. Réessayez plus tard.");
  return <PlateformeEntreprises etat={data as EtatPlateforme} departs={(departs.data ?? []) as Depart[]} />;
}
