import { PassThrough, pipeline, Readable } from "node:stream";
import JSZip from "jszip";

export type EntreeZip = { nom: string; contenu: () => Promise<Buffer | string | null> };

/** Segment de chemin sans séparateur ni remontée, lisible sur tous les systèmes. */
export function segmentSur(texte: string, max = 80): string {
  const s = texte.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "_").trim().slice(0, max);
  return s || "_";
}

/**
 * Archive produite au fil du téléchargement, comme l'export de départ : les
 * premiers octets partent tout de suite et un seul fichier est en mémoire à la
 * fois. Sans cela, le relais coupe au bout de 60 s, avant la première réponse.
 * Un contenu `null` donne un fichier vide, à nommer dans `fin`, écrit en
 * dernier une fois tous les autres lus.
 */
export function zipEnFlux(entrees: EntreeZip[], fin?: EntreeZip): ReadableStream<Uint8Array> {
  const zip = new JSZip();
  const differe = ({ nom, contenu }: EntreeZip) => zip.file(nom, Readable.from((async function* () {
    const c = await contenu();
    if (c?.length) yield typeof c === "string" ? Buffer.from(c) : c;
  })(), { objectMode: false }));
  entrees.forEach(differe);
  if (fin) differe(fin);
  const sortie = new PassThrough();
  pipeline(zip.generateNodeStream({ streamFiles: true, compression: "STORE" }), sortie, (err) => {
    if (err) console.error("Archive interrompue :", err.message);
  });
  return Readable.toWeb(sortie) as ReadableStream<Uint8Array>;
}
