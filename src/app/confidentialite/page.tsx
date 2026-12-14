import { notFound } from "next/navigation";
import { TexteDeclaration } from "@/components/confidentialite/texte-declaration";
import { declarationEnVigueur } from "@/lib/entreprise/declaration";
import { NOM_MARQUE } from "@/lib/marque";

export const metadata = { title: `Déclaration de confidentialité — ${NOM_MARQUE}` };

/** Page publique : lisible sans compte, avant l'inscription comme après. */
export default async function PageConfidentialite() {
  const declaration = await declarationEnVigueur();
  if (!declaration) notFound();
  const date = new Date(declaration.publie_le).toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" });
  return (
    <div className="min-h-screen bg-gray-50 px-4 py-6">
      <div className="mx-auto max-w-4xl">
        <a href="/dashboard" className="inline-flex items-center min-h-touch text-sm text-blue-700 hover:underline">Retour à l&apos;application</a>
        <main className="mt-2 rounded-xl border border-gray-200 bg-white p-5 sm:p-8">
          <TexteDeclaration texte={declaration.texte} />
          <p className="mt-8 border-t border-gray-200 pt-4 text-sm text-gray-500">Version {declaration.version}, publiée le {date}.</p>
        </main>
      </div>
    </div>
  );
}
