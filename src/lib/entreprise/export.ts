import { PassThrough, pipeline, Readable } from "node:stream";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decomposerUrlStockage } from "@/lib/utils/url-signee";
import { NOM_MARQUE } from "@/lib/marque";

export interface Fichier { bucket: string; chemin: string; taille: number | null }
type Ligne = Record<string, unknown>;

/** Au-delà, l'export se fait en plusieurs archives : le format ZIP simple s'arrête à 4 Go. */
const TAILLE_PARTIE = 1_500_000_000;
const ESSAIS = 3;

/** Nécessaires au classeur : lues avant de répondre, une panne donne une vraie erreur. */
const LISIBLES = ["entreprises", "profiles", "chantiers", "visites", "reponses", "ecarts", "documents", "categories", "themes", "points_controle", "destinataires"] as const;
/** Lues au fil du téléchargement, une à la fois. */
const AUTRES = ["chantier_inspecteurs", "rapport_versions", "visite_avenants", "visite_archives", "ecart_suivis", "ecart_evenements", "ecart_pieces",
  "comparaisons", "comparaison_annotations", "comparaison_nc_links", "base_documentaire", "point_controle_documents", "point_controle_doc_liens",
  "clients", "prestations", "factures", "facture_lignes", "facture_sources", "facturation_parametres", "facturation_executions", "audit_logs"] as const;
export const TABLES_EXPORTEES: readonly string[] = [...LISIBLES, ...AUTRES];

export function decouper(fichiers: Fichier[], maximum = TAILLE_PARTIE): Fichier[][] {
  const parties: Fichier[][] = [[]];
  let taille = 0;
  for (const f of fichiers) {
    if (taille > 0 && taille + (f.taille ?? 0) > maximum) { parties.push([]); taille = 0; }
    parties[parties.length - 1].push(f);
    taille += f.taille ?? 0;
  }
  return parties;
}

async function lireTable(supabase: SupabaseClient, table: string): Promise<Ligne[]> {
  const { data, error } = await supabase.rpc("exporter_table", { p_table: table });
  if (error || !Array.isArray(data)) throw new Error(`Export de ${table} : ${error?.message ?? "réponse inattendue"}`);
  return data;
}

const JOUR = (v: unknown) => typeof v === "string" && v ? new Date(v).toLocaleDateString("fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Zurich" }) : "";
const VALEURS: Record<string, string> = { conforme: "Conforme", non_conforme: "Non conforme", pas_necessaire: "Pas nécessaire", remarques: "Remarque",
  brouillon: "Brouillon", en_cours: "En cours", terminee: "Terminée", ouvert: "Ouvert", en_cours_correction: "En cours de correction", a_verifier: "À vérifier", corrige: "Corrigé" };
const libelle = (v: unknown) => VALEURS[String(v)] ?? v ?? "";

/** Emplacement, dans l'archive, d'un fichier désigné par une URL ou un chemin en base. */
function dansArchive(reference: unknown, bucket: string): string {
  if (typeof reference !== "string" || !reference) return "";
  const f = decomposerUrlStockage(reference);
  return f ? `fichiers/${f.bucket}/${f.chemin}` : reference.startsWith("https://") ? "" : `fichiers/${bucket}/${reference}`;
}

/** Classeur à lire sans outil particulier ; les fichiers JSON restent la copie complète. */
export async function construireClasseur(t: Record<string, Ligne[]>): Promise<Buffer> {
  const index = (table: string) => new Map(t[table].map((l) => [l.id, l]));
  const chantiers = index("chantiers"), visites = index("visites"), points = index("points_controle"), personnes = index("profiles"), reponses = index("reponses");
  const categories = index("categories"), themes = index("themes");
  const nom = (id: unknown) => { const c = chantiers.get(id); return c?.nom ?? c?.adresse ?? ""; };
  const feuilles: Record<string, Ligne[]> = {
    Chantiers: t.chantiers.map((c) => ({ Nom: c.nom, Adresse: c.adresse, "Nature des travaux": c.nature_travaux, "Réf. communale": c.ref_communale, "N° CAMAC": c.numero_camac,
      "N° parcelle": c.numero_parcelle, "N° ECA": c.numero_eca, Contact: c.contact_nom, Archivé: c.archived ? "Oui" : "Non", Créé: JOUR(c.created_at) })),
    Visites: t.visites.map((v) => ({ Chantier: nom(v.chantier_id), Date: JOUR(v.date_visite), Contrôleur: personnes.get(v.inspecteur_id)?.nom, État: libelle(v.statut),
      "Renseignements par": v.renseignements_par, "Remarques générales": v.remarques_generales, Rapport: dansArchive(v.rapport_url, "rapports") })),
    Réponses: t.reponses.map((r) => { const v = visites.get(r.visite_id); return { Chantier: nom(v?.chantier_id), Date: JOUR(v?.date_visite), Point: points.get(r.point_controle_id)?.intitule,
      "Base légale": points.get(r.point_controle_id)?.base_legale, Réponse: libelle(r.valeur), Remarque: r.remarque,
      Photos: (Array.isArray(r.photos) ? r.photos : []).map((p) => dansArchive(p, "visite-photos")).join("\n") }; }),
    "Non-conformités": t.ecarts.map((e) => ({ "N°": e.numero, Chantier: nom(e.chantier_id), Visite: JOUR(visites.get(reponses.get(e.reponse_id)?.visite_id)?.date_visite), Titre: e.titre,
      Description: e.description, État: libelle(e.statut), Délai: JOUR(e.delai), Créée: JOUR(e.created_at) })),
    Documents: t.documents.map((d) => ({ Chantier: nom(d.chantier_id), Nom: d.nom, Catégorie: d.categorie, Version: d.version, Fichier: dansArchive(d.fichier_url, "rapports") })),
    Destinataires: t.destinataires.map((d) => ({ Chantier: nom(d.chantier_id), Nom: d.nom, Organisation: d.organisation, Email: d.email })),
    "Points de contrôle": t.points_controle.map((p) => ({ Famille: p.famille, Catégorie: categories.get(p.categorie_id)?.libelle, Thème: themes.get(p.theme_id)?.libelle, Point: p.intitule,
      "Base légale": p.base_legale, Objet: p.objet, Explications: p.explications, Actif: p.actif ? "Oui" : "Non", Personnalisé: p.is_custom ? "Oui" : "Non" })),
    Comptes: t.profiles.map((p) => ({ Nom: p.nom, Email: p.email, Rôle: p.role, Désactivé: JOUR(p.desactive_le) })),
  };
  const classeur = new ExcelJS.Workbook();
  for (const [titre, lignes] of Object.entries(feuilles)) {
    const feuille = classeur.addWorksheet(titre);
    if (!lignes.length) { feuille.addRow(["Aucune donnée"]); continue; }
    feuille.columns = Object.keys(lignes[0]).map((c) => ({ header: c, key: c, width: Math.min(60, Math.max(12, c.length + 2)) }));
    feuille.getRow(1).font = { bold: true };
    feuille.views = [{ state: "frozen", ySplit: 1 }];
    // 32 767 caractères : limite d'une cellule Excel. Le texte entier est dans le JSON.
    for (const l of lignes) feuille.addRow(Object.fromEntries(Object.entries(l).map(([c, v]) => [c, typeof v === "string" ? v.slice(0, 32_000) : v ?? ""])));
  }
  return Buffer.from(await classeur.xlsx.writeBuffer());
}

async function telecharger(service: SupabaseClient, f: Fichier): Promise<Buffer | null> {
  for (let essai = 1; ; essai++) {
    const { data, error } = await service.storage.from(f.bucket).download(f.chemin);
    if (data) {
      const octets = Buffer.from(await data.arrayBuffer());
      if (f.taille === null || octets.length === f.taille) return octets;
    }
    if (essai === ESSAIS) { console.error(`Export, fichier illisible (${f.bucket}) :`, error?.message ?? "taille inattendue"); return null; }
    await new Promise((r) => setTimeout(r, 300 * essai));
  }
}

const LISEZ_MOI = (partie: number, parties: number) => `EXPORT DE VOS DONNÉES — ${NOM_MARQUE}
${parties > 1 ? `\nPartie ${partie} sur ${parties}. Toutes les parties sont nécessaires ; les données sont dans la première.\n` : ""}
donnees.xlsx        vos données à lire dans Excel
donnees/            la copie complète, table par table, au format JSON
fichiers/           rapports, photos, documents et pièces jointes
controle.txt        dit si cette archive est complète : à ouvrir en premier
`;

/**
 * Archive complète, produite au fil du téléchargement : un seul fichier en
 * mémoire à la fois. Une table illisible interrompt l'envoi, le navigateur
 * signale alors un téléchargement échoué ; un fichier illisible est nommé dans
 * `controle.txt`, toujours écrit en dernier.
 */
export async function construireExport({ supabase, service, fichiers, partie, parties, termine }: {
  supabase: SupabaseClient; service: SupabaseClient; fichiers: Fichier[]; partie: number; parties: number;
  termine: (bilan: { fichiers: number; manquants: number }) => Promise<void>;
}): Promise<ReadableStream<Uint8Array>> {
  const zip = new JSZip();
  // Le contenu n'est produit qu'au moment où l'archive l'atteint.
  const differe = (nom: string, contenu: () => Promise<Buffer | string | null>) => zip.file(nom, Readable.from((async function* () {
    const c = await contenu();
    if (c?.length) yield typeof c === "string" ? Buffer.from(c) : c;
  })(), { objectMode: false }));

  zip.file("LISEZ-MOI.txt", LISEZ_MOI(partie, parties));
  if (partie === 1) {
    const tables: Record<string, Ligne[]> = {};
    for (const table of LISIBLES) tables[table] = await lireTable(supabase, table);
    zip.file("donnees.xlsx", await construireClasseur(tables));
    for (const table of LISIBLES) zip.file(`donnees/${table}.json`, JSON.stringify(tables[table], null, 1));
    for (const table of AUTRES) differe(`donnees/${table}.json`, async () => JSON.stringify(await lireTable(supabase, table), null, 1));
  }
  const manquants: string[] = [];
  for (const f of fichiers) {
    const nom = `fichiers/${f.bucket}/${f.chemin}`;
    differe(nom, async () => {
      const octets = await telecharger(service, f);
      if (!octets) manquants.push(nom);
      return octets;
    });
  }
  differe("controle.txt", async () => {
    await termine({ fichiers: fichiers.length - manquants.length, manquants: manquants.length });
    return `${manquants.length ? `EXPORT INCOMPLET : ${manquants.length} fichier(s) illisible(s). Refaites l'export.` : "EXPORT COMPLET"}
Partie ${partie} sur ${parties}, le ${new Date().toLocaleString("fr-CH", { timeZone: "Europe/Zurich" })}
Fichiers inclus : ${fichiers.length - manquants.length} sur ${fichiers.length}
${manquants.join("\n")}
`;
  });
  const sortie = new PassThrough();
  pipeline(zip.generateNodeStream({ streamFiles: true, compression: "STORE" }), sortie, (err) => {
    if (err) console.error("Export interrompu :", err.message);
  });
  return Readable.toWeb(sortie) as ReadableStream<Uint8Array>;
}
