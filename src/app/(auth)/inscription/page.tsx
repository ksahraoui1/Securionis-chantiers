import { inscriptionsOuvertes } from "@/lib/entreprise/inscription";
import { declarationPubliee } from "@/lib/entreprise/declaration";
import { FormulaireInscription } from "./formulaire-inscription";

export const metadata = { title: "Inscrire votre entreprise" };

export default async function PageInscription() {
  if (!(await inscriptionsOuvertes())) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-400 p-5 sm:p-8 text-center">
        <h1 className="text-xl font-bold text-gray-900">Inscriptions fermées</h1>
        <p className="text-sm text-gray-600 mt-3">Il n&apos;est pas possible d&apos;inscrire une nouvelle entreprise pour le moment.</p>
        <a href="/login" className="mt-4 inline-flex items-center min-h-touch text-sm text-blue-600 hover:underline">Retour à la connexion</a>
      </div>
    );
  }
  return <FormulaireInscription confidentialite={await declarationPubliee()} />;
}
