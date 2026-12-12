import { lireDeclaration, type Morceau } from "@/lib/confidentialite";

function Texte({ contenu }: { contenu: Morceau[] }) {
  return contenu.map((m, i) => {
    const texte = m.gras ? <strong key={i} className="font-semibold text-gray-900">{m.texte}</strong> : m.texte;
    return m.lien ? <a key={i} href={m.lien} rel="noopener noreferrer" className="text-blue-700 underline break-words">{texte}</a> : texte;
  });
}

/** Rendu de la déclaration. `apercu` : titres d'un niveau plus bas, dans une fenêtre qui a le sien. */
export function TexteDeclaration({ texte, apercu = false }: { texte: string; apercu?: boolean }) {
  return (
    <div className="@container space-y-4 text-gray-700 leading-relaxed">
      {lireDeclaration(texte).map((b, i) => {
        if (b.type === "titre") {
          const Titre = `h${b.niveau + (apercu ? 2 : 0)}` as "h1" | "h2" | "h3" | "h4" | "h5";
          const taille = b.niveau === 1 ? "text-2xl font-bold" : b.niveau === 2 ? "text-lg font-semibold pt-4" : "font-semibold pt-2";
          return <Titre key={i} className={`${taille} text-gray-900`}><Texte contenu={b.contenu} /></Titre>;
        }
        if (b.type === "liste") return <ul key={i} className="list-disc pl-5 space-y-2">{b.elements.map((e, j) => <li key={j}><Texte contenu={e} /></li>)}</ul>;
        if (b.type === "paragraphe") return <p key={i}><Texte contenu={b.contenu} /></p>;
        // Dans un cadre étroit (téléphone, aperçu), chaque ligne devient un bloc et chaque cellule porte le nom de sa colonne.
        return (
          <table key={i} className="block w-full text-sm @2xl:table @2xl:border-collapse">
            <thead className="hidden @2xl:table-header-group">
              <tr>{b.entetes.map((e, j) => <th key={j} scope="col" className="border-b border-gray-300 p-2 text-left align-bottom font-semibold text-gray-900"><Texte contenu={e} /></th>)}</tr>
            </thead>
            <tbody className="block space-y-3 @2xl:table-row-group">
              {b.lignes.map((l, j) => (
                <tr key={j} className="block space-y-1 rounded-lg border border-gray-200 p-3 @2xl:table-row @2xl:border-0">
                  {l.map((c, k) => (
                    <td key={k} className="block break-words @2xl:table-cell @2xl:border-b @2xl:border-gray-200 @2xl:p-2 @2xl:align-top">
                      {k > 0 && <span className="block text-xs text-gray-500 @2xl:hidden"><Texte contenu={b.entetes[k] ?? []} /></span>}
                      <Texte contenu={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}
