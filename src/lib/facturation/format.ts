// Formats suisses de la facturation. Module pur : ni React, ni Supabase.

const MOIS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

const FUSEAU = "Europe/Zurich";

/** Centimes entiers, pour ne jamais additionner des flottants. */
export function enCentimes(valeur: number): number {
  return Math.round(valeur * 100);
}

/** `1'900.00` — apostrophe des milliers, deux décimales (facture). */
export function formatMontant(valeur: number): string {
  const centimes = enCentimes(valeur);
  const signe = centimes < 0 ? "-" : "";
  const absolu = Math.abs(centimes);
  const entiers = Math.floor(absolu / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return `${signe}${entiers}.${String(absolu % 100).padStart(2, "0")}`;
}

/** `1 900.00` — espace des milliers, exigé par la QR-facture. */
export function formatMontantQr(valeur: number): string {
  return formatMontant(valeur).replace(/'/g, " ");
}

/** `4.00 forfait`, `0.75 h`. */
export function formatQuantite(quantite: number, unite: string): string {
  return `${formatMontant(quantite).replace(/'/g, "")} ${unite}`;
}

function decomposer(dateIso: string): { a: number; m: number; j: number } {
  const correspondance = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso);
  if (!correspondance) throw new Error(`Date invalide : ${dateIso}`);
  return { a: Number(correspondance[1]), m: Number(correspondance[2]), j: Number(correspondance[3]) };
}

const deux = (n: number) => String(n).padStart(2, "0");

/** `30.11.2026`. */
export function formatDate(dateIso: string): string {
  const { a, m, j } = decomposer(dateIso);
  return `${deux(j)}.${deux(m)}.${a}`;
}

/** `06 novembre 2025`. */
export function formatDateLongue(dateIso: string): string {
  const { a, m, j } = decomposer(dateIso);
  return `${deux(j)} ${MOIS[m - 1]} ${a}`;
}

function joindreEt(elements: string[]): string {
  if (elements.length <= 1) return elements.join("");
  return `${elements.slice(0, -1).join(", ")} et ${elements[elements.length - 1]}`;
}

/**
 * `03, 16, 24 et 30.11.2026` — jours sur deux chiffres, « et » avant le
 * dernier, mois et année une seule fois. Une date : `24.11.2026`.
 * Plusieurs mois (prestations tardives) : un groupe par mois, séparés par une
 * virgule : `28.10.2026, 03 et 16.11.2026`.
 */
export function formatDatesGroupees(datesIso: string[]): string {
  const uniques = [...new Set(datesIso.map((d) => d.slice(0, 10)))].sort();
  const groupes = new Map<string, number[]>();
  for (const d of uniques) {
    const { a, m, j } = decomposer(d);
    const cle = `${deux(m)}.${a}`;
    const jours = groupes.get(cle) ?? [];
    jours.push(j);
    groupes.set(cle, jours);
  }
  return [...groupes.entries()]
    .map(([moisAnnee, jours]) => `${joindreEt(jours.map(deux))}.${moisAnnee}`)
    .join(", ");
}

/** `243613` → `243'613`. */
function milliers(chiffres: string): string {
  return chiffres.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

/**
 * Numéros CAMAC tels que saisis (`219'998 et 240’968`, `450 000`) → liste
 * normalisée (`["219'998", "240'968"]`). Les séparateurs de milliers saisis
 * (apostrophe droite ou typographique, espace) sont ignorés puis recalculés.
 */
export function extraireCamac(saisie: string | null | undefined): string[] {
  if (!saisie) return [];
  const groupes = saisie.match(/\d(?:[\d'’  ]*\d)?/g) ?? [];
  return groupes.map((g) => milliers(g.replace(/[^\d]/g, ""))).filter((g) => g.length > 0);
}

/** `CAMAC 219'998 et 240'968`, ou chaîne vide sans numéro. */
export function formatCamac(saisie: string | null | undefined): string {
  const numeros = extraireCamac(saisie);
  return numeros.length === 0 ? "" : `CAMAC ${joindreEt(numeros)}`;
}

/** Date du jour à Zurich, `AAAA-MM-JJ`. */
export function aujourdhuiZurich(maintenant: Date = new Date()): string {
  const parties = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(maintenant);
  const valeur = (type: string) => parties.find((p) => p.type === type)?.value ?? "";
  return `${valeur("year")}-${valeur("month")}-${valeur("day")}`;
}

/** Premier jour du mois précédent la date donnée (heure de Zurich). */
export function moisPrecedent(maintenant: Date = new Date()): string {
  const { a, m } = decomposer(aujourdhuiZurich(maintenant));
  return m === 1 ? `${a - 1}-12-01` : `${a}-${deux(m - 1)}-01`;
}

/** `2026-11` ou `2026-11-xx` → `2026-11-01` ; `null` si invalide. */
export function normaliserPeriode(saisie: string): string | null {
  const correspondance = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(saisie.trim());
  if (!correspondance) return null;
  const mois = Number(correspondance[2]);
  if (mois < 1 || mois > 12) return null;
  return `${correspondance[1]}-${correspondance[2]}-01`;
}

/** Dernier jour du mois d'une période `AAAA-MM-01`. */
export function finDePeriode(periode: string): string {
  const { a, m } = decomposer(periode);
  const dernier = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${a}-${deux(m)}-${deux(dernier)}`;
}

/** `novembre 2026`. */
export function libellePeriode(periode: string): string {
  const { a, m } = decomposer(periode);
  return `${MOIS[m - 1]} ${a}`;
}
