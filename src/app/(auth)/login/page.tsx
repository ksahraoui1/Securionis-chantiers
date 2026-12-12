import { inscriptionsOuvertes } from "@/lib/entreprise/inscription";
import { FormulaireConnexion } from "./formulaire-connexion";

export default async function LoginPage() {
  return <FormulaireConnexion inscriptionOuverte={await inscriptionsOuvertes()} />;
}
