/**
 * Déclaration de confidentialité, publiée en Markdown depuis Plateforme.
 * Lecture d'un sous-ensemble volontairement réduit (titres, paragraphes, gras,
 * liens, listes, tableaux) : le texte n'est jamais converti en HTML, il est
 * rendu par React. Module pur, partagé par l'aperçu et le serveur.
 */
export interface Morceau { texte: string; gras?: boolean; lien?: string }
export type Bloc =
  | { type: "titre"; niveau: 1 | 2 | 3; contenu: Morceau[] }
  | { type: "paragraphe"; contenu: Morceau[] }
  | { type: "liste"; elements: Morceau[][] }
  | { type: "tableau"; entetes: Morceau[][]; lignes: Morceau[][][] };

export const TAILLE_MAX_DECLARATION = 60_000;
const TAILLE_MIN = 500;
const LIEN_PERMIS = /^(?:https:\/\/|mailto:)[^\s]+$/;
/** Ligne « date · @auteur » que l'export de Claude Docs place sous le titre. */
const SIGNATURE_DOCS = /^[^\n]{4,30} · @[^\n]+$/;

export function normaliserDeclaration(texte: string): string {
  const lignes = texte.replace(/^﻿/, "").replace(/\r\n?/g, "\n").trim().split("\n");
  const section = lignes.findIndex((l) => l.startsWith("## "));
  return lignes.filter((l, i) => !(i < section && SIGNATURE_DOCS.test(l))).map((l) => l.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n");
}

function lireTexte(source: string, style: Omit<Morceau, "texte"> = {}): Morceau[] {
  const sortie: Morceau[] = [];
  const ajouter = (texte: string) => {
    const dernier = sortie.at(-1);
    if (dernier && dernier.lien === style.lien && dernier.gras === style.gras) dernier.texte += texte;
    else sortie.push({ texte, ...style });
  };
  for (let reste = source; reste;) {
    const echappe = /^\\([!-/:-@[-`{-~])/.exec(reste);
    const gras = style.gras ? null : /^\*\*((?:\\.|[^\\])+?)\*\*/.exec(reste);
    const lien = style.lien ? null : /^\[((?:\\.|[^\\[\]])+)\]\(([^()\s]+)\)/.exec(reste);
    if (echappe) { ajouter(echappe[1]); reste = reste.slice(2); }
    else if (gras) { sortie.push(...lireTexte(gras[1], { ...style, gras: true })); reste = reste.slice(gras[0].length); }
    else if (lien) { sortie.push(...lireTexte(lien[1], { ...style, lien: lien[2] })); reste = reste.slice(lien[0].length); }
    else { ajouter(reste[0]); reste = reste.slice(1); }
  }
  return sortie;
}

/** Cellules d'une ligne de tableau ; `\|` reste un caractère. */
const cellules = (ligne: string) => ligne.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => lireTexte(c.trim()));

export function lireDeclaration(texte: string): Bloc[] {
  const blocs: Bloc[] = [];
  const lignes = normaliserDeclaration(texte).split("\n");
  for (let i = 0; i < lignes.length; i++) {
    const ligne = lignes[i];
    if (!ligne.trim()) continue;
    const titre = /^(#{1,3}) +(.+)$/.exec(ligne);
    if (titre) blocs.push({ type: "titre", niveau: titre[1].length as 1 | 2 | 3, contenu: lireTexte(titre[2]) });
    else if (/^[-*] /.test(ligne)) {
      const elements: Morceau[][] = [];
      for (; i < lignes.length && /^[-*] /.test(lignes[i]); i++) elements.push(lireTexte(lignes[i].slice(2).trim()));
      blocs.push({ type: "liste", elements });
      i--;
    } else if (ligne.startsWith("|") && /^\|(?: *:?-+:? *\|)+$/.test(lignes[i + 1] ?? "")) {
      const entetes = cellules(ligne);
      const rangs: Morceau[][][] = [];
      for (i += 2; i < lignes.length && lignes[i].startsWith("|"); i++) rangs.push(cellules(lignes[i]));
      blocs.push({ type: "tableau", entetes, lignes: rangs });
      i--;
    } else {
      const suite = [ligne.trim()];
      while (lignes[i + 1]?.trim() && !/^(?:#{1,3} |[-*] |\|)/.test(lignes[i + 1])) suite.push(lignes[++i].trim());
      blocs.push({ type: "paragraphe", contenu: lireTexte(suite.join(" ")) });
    }
  }
  return blocs;
}

/** Ce qui empêche la publication ; liste vide si le texte est prêt. */
export function verifierDeclaration(texte: string): string[] {
  const propre = normaliserDeclaration(texte);
  if (propre.length < TAILLE_MIN) return ["Le texte est trop court pour une déclaration de confidentialité."];
  if (propre.length > TAILLE_MAX_DECLARATION) return ["Le texte est trop long (60 000 caractères au plus)."];
  const erreurs: string[] = [];
  const blocs = lireDeclaration(propre);
  const texteDe = (m: Morceau[]) => m.map((x) => x.texte).join("");
  const groupes = blocs.flatMap((b) => b.type === "liste" ? b.elements : b.type === "tableau" ? [...b.entetes, ...b.lignes.flat()] : [b.contenu]);

  if (blocs[0]?.type !== "titre" || blocs[0].niveau !== 1) erreurs.push("Le texte doit commencer par son titre.");
  if (/^[-*] \[[ xX]\] /m.test(propre) || blocs.some((b) => b.type === "titre" && /à compléter/i.test(texteDe(b.contenu).normalize("NFC"))))
    erreurs.push("La section « À compléter avant publication » est encore présente. Supprimez-la du document.");
  else {
    const crochets = [...new Set(groupes.flatMap((g) => texteDe(g).match(/\[[^\]]*\]?/g) ?? []))];
    if (crochets.length) erreurs.push(`Texte entre crochets à compléter : ${crochets.slice(0, 8).join(", ")}.`);
  }
  const liens = [...new Set(groupes.flat().flatMap((m) => m.lien && !LIEN_PERMIS.test(m.lien) ? [m.lien] : []))];
  if (liens.length) erreurs.push(`Lien refusé (https ou email seulement) : ${liens.slice(0, 5).join(", ")}.`);
  if (blocs.some((b) => b.type === "tableau" && b.lignes.some((l) => l.length !== b.entetes.length))) erreurs.push("Un tableau a une ligne incomplète.");
  const inconnues = propre.split("\n").filter((l) => /^(?:\s+\S|\d+[.)] |>|```|~~~|#{4,} |!\[|<|-{3,}$|\*{3,}$)/.test(l));
  if (inconnues.length) erreurs.push(`Mise en forme non prise en charge : « ${inconnues[0].trim().slice(0, 60)} ». Utilisez des titres, paragraphes, listes à puces et tableaux.`);
  return erreurs;
}
