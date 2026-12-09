// Service pur de facturation : regroupement → calcul → modèle de facture.
// Aucune dépendance à React, Supabase ou à l'horloge (tout est passé en
// paramètre) : c'est ce qui le rend testable de bout en bout.

import {
  enCentimes, extraireCamac, finDePeriode, formatCamac, formatDateLongue, formatDatesGroupees,
} from "@/lib/facturation/format";
import type {
  Brouillon, ChantierFacturation, ClientFacturation, LigneBrouillon, ParametresGeneration,
  PrestationFacturable, SourceBrouillon, VisiteFacturable,
} from "@/lib/facturation/types";

/** Ce qu'un administrateur a retouché sur une position, conservé au recalcul. */
export interface SurchargeLigne {
  description?: string;
  ligne_dates?: string;
  quantite?: number;
  prix_unitaire?: number;
}

export interface Composition {
  client: ClientFacturation;
  chantiers: ChantierFacturation[];
  sources: SourceBrouillon[];
  /** Clé de position (`c:<chantier>` ou `p:<prestation>`) → retouches. */
  surcharges?: Map<string, SurchargeLigne>;
  /** Positions ajoutées à la main, reportées en fin de facture. */
  manuelles?: LigneBrouillon[];
}

export function cleSource(source: Pick<SourceBrouillon, "visite_id" | "prestation_id" | "chantier_id">): string {
  if (source.prestation_id) return `p:${source.prestation_id}`;
  return `c:${source.chantier_id ?? "sans-chantier"}`;
}

export function identifiantSource(source: Pick<SourceBrouillon, "visite_id" | "prestation_id">): string {
  return (source.visite_id ?? source.prestation_id) as string;
}

export function montantLigne(quantite: number, prix: number): number {
  // Même arrondi que la base : round(q × p, 2), en centimes entiers.
  return Math.round((enCentimes(quantite) * enCentimes(prix)) / 100) / 100;
}

/** Minutes → heures, arrondies vers le haut au pas configuré (¼ h par défaut). */
export function heuresArrondies(minutes: number, pasMinutes: number): number {
  if (minutes <= 0) return 0;
  const arrondies = Math.ceil(minutes / pasMinutes) * pasMinutes;
  return Math.round((arrondies / 60) * 100) / 100;
}

/** `CAMAC 243'613 - <projet>` ; le libellé de facture remplace le projet. */
export function descriptionDossier(chantier: ChantierFacturation): string {
  const projet = (chantier.libelle_facture ?? chantier.nature_travaux ?? chantier.nom ?? "").trim();
  return [formatCamac(chantier.numero_camac), projet].filter((partie) => partie.length > 0).join(" - ");
}

function comparerCamac(a: ChantierFacturation | undefined, b: ChantierFacturation | undefined): number {
  const na = Number((extraireCamac(a?.numero_camac)[0] ?? "").replace(/'/g, "")) || Number.MAX_SAFE_INTEGER;
  const nb = Number((extraireCamac(b?.numero_camac)[0] ?? "").replace(/'/g, "")) || Number.MAX_SAFE_INTEGER;
  return na - nb;
}

/**
 * Recompose les positions à partir des sources non exclues. Une position par
 * dossier pour les visites, une par prestation libre. Ordre : date de la
 * première prestation, puis numéro CAMAC. Les positions manuelles suivent.
 */
export function composer(entree: Composition): { lignes: LigneBrouillon[]; sources: SourceBrouillon[]; total: number } {
  const { client } = entree;
  const chantiers = new Map(entree.chantiers.map((c) => [c.id, c]));
  const surcharges = entree.surcharges ?? new Map<string, SurchargeLigne>();
  const horaire = client.mode === "horaire";
  const unite = horaire ? "h" : "forfait";

  const groupes = new Map<string, SourceBrouillon[]>();
  for (const source of entree.sources) {
    if (source.exclue) continue;
    const cle = cleSource(source);
    groupes.set(cle, [...(groupes.get(cle) ?? []), source]);
  }

  const ordonnes = [...groupes.entries()].sort(([cleA, a], [cleB, b]) => {
    const premiereA = a.map((s) => s.date_source).sort()[0];
    const premiereB = b.map((s) => s.date_source).sort()[0];
    if (premiereA !== premiereB) return premiereA < premiereB ? -1 : 1;
    const parCamac = comparerCamac(chantiers.get(a[0].chantier_id ?? ""), chantiers.get(b[0].chantier_id ?? ""));
    return parCamac !== 0 ? parCamac : cleA.localeCompare(cleB);
  });

  const lignes: LigneBrouillon[] = [];
  const positionParCle = new Map<string, number>();
  for (const [cle, sources] of ordonnes) {
    const chantier = chantiers.get(sources[0].chantier_id ?? "");
    const prestation = cle.startsWith("p:") ? sources[0] : null;
    const dates = sources.map((s) => s.date_source);

    let quantite: number;
    if (prestation && prestation.quantite != null) {
      quantite = prestation.quantite;
    } else if (horaire) {
      const minutes = sources.reduce((somme, s) => somme + (s.duree_minutes ?? client.duree_visite_minutes), 0);
      quantite = heuresArrondies(minutes, client.arrondi_minutes);
    } else {
      quantite = sources.length;
    }
    const prixDefaut = chantier?.tarif_facture ?? client.tarif_unitaire;
    const surcharge = surcharges.get(cle) ?? {};
    const ligne: LigneBrouillon = {
      chantier_id: chantier?.id ?? null,
      ligne_dates: surcharge.ligne_dates ?? (prestation ? formatDateLongue(dates[0]) : formatDatesGroupees(dates)),
      description: surcharge.description ?? (prestation ? (prestation.description ?? "") : chantier ? descriptionDossier(chantier) : ""),
      quantite: surcharge.quantite ?? quantite,
      unite,
      prix_unitaire: surcharge.prix_unitaire ?? prixDefaut,
      montant: 0,
      manuelle: false,
    };
    ligne.montant = montantLigne(ligne.quantite, ligne.prix_unitaire);
    lignes.push(ligne);
    positionParCle.set(cle, lignes.length);
  }
  for (const manuelle of entree.manuelles ?? []) {
    lignes.push({ ...manuelle, manuelle: true, montant: montantLigne(manuelle.quantite, manuelle.prix_unitaire) });
  }

  const sources = entree.sources.map((s) => ({
    ...s,
    ligne: s.exclue ? null : (positionParCle.get(cleSource(s)) ?? null),
  }));
  const total = lignes.reduce((somme, l) => somme + enCentimes(l.montant), 0) / 100;
  return { lignes, sources, total };
}

export interface EntreeGeneration {
  periode: string;
  /** Date du jour à Zurich (`AAAA-MM-JJ`), pour le mode « date de génération ». */
  aujourdhui: string;
  parametres: ParametresGeneration;
  client: ClientFacturation;
  chantiers: ChantierFacturation[];
  /** Visites terminées et non encore facturées des dossiers du client. */
  visites: VisiteFacturable[];
  /** Prestations libres non encore facturées du client. */
  prestations: PrestationFacturable[];
}

/**
 * Brouillon d'un client pour un mois, ou `null` s'il n'y a rien à facturer
 * (jamais de facture à 0.00). Les prestations antérieures au mois non encore
 * facturées sont reprises (« tardives ») ; celles postérieures sont ignorées,
 * comme celles antérieures à `facturer_depuis` (facturées hors application).
 */
export function construireBrouillon(entree: EntreeGeneration): Brouillon | null {
  const { client, periode, parametres } = entree;
  if (!client.actif) return null;
  const fin = finDePeriode(periode);
  const dossiers = new Map(entree.chantiers.filter((c) => c.client_id === client.id).map((c) => [c.id, c]));
  const debut = parametres.facturer_depuis ?? "";

  const sources: SourceBrouillon[] = [];
  for (const visite of entree.visites) {
    if (!dossiers.has(visite.chantier_id) || visite.date_visite > fin || visite.date_visite < debut) continue;
    sources.push({
      visite_id: visite.id, prestation_id: null, chantier_id: visite.chantier_id,
      date_source: visite.date_visite,
      duree_minutes: client.mode === "horaire" ? client.duree_visite_minutes : null,
      exclue: false, tardive: visite.date_visite < periode, ligne: null,
    });
  }
  for (const prestation of entree.prestations) {
    if (prestation.client_id !== client.id || prestation.date_prestation > fin || prestation.date_prestation < debut) continue;
    sources.push({
      visite_id: null, prestation_id: prestation.id, chantier_id: prestation.chantier_id,
      date_source: prestation.date_prestation,
      duree_minutes: client.mode === "horaire" ? (prestation.duree_minutes ?? client.duree_visite_minutes) : null,
      exclue: false, tardive: prestation.date_prestation < periode, ligne: null,
      description: prestation.description, quantite: prestation.quantite,
    });
  }
  if (sources.length === 0) return null;

  const { lignes, sources: placees, total } = composer({ client, chantiers: [...dossiers.values()], sources });
  if (total <= 0) return null;

  const alertes: string[] = [];
  const tardives = placees.filter((s) => s.tardive);
  if (tardives.length > 0 && parametres.tardives_mode === "signaler") {
    const dates = formatDatesGroupees(tardives.map((s) => s.date_source));
    alertes.push(`${tardives.length} prestation(s) d'un mois antérieur reportée(s) sur cette facture : ${dates}. À vérifier avant émission.`);
  }

  return {
    client_id: client.id,
    periode,
    date_facture: parametres.date_facture_mode === "date_generation" ? entree.aujourdhui : fin,
    lignes,
    sources: placees,
    total,
    alertes,
  };
}

/**
 * Relit un brouillon enregistré sous forme de retouches : recomposer avec
 * ces surcharges reproduit exactement les positions stockées, et une
 * exclusion ne recalcule que la position concernée.
 */
export function surchargesDepuisBrouillon(
  lignes: Array<LigneBrouillon & { position: number }>,
  sources: SourceBrouillon[],
): { surcharges: Map<string, SurchargeLigne>; manuelles: LigneBrouillon[] } {
  const surcharges = new Map<string, SurchargeLigne>();
  const parPosition = new Map(lignes.map((l) => [l.position, l]));
  for (const source of sources) {
    if (source.ligne == null) continue;
    const ligne = parPosition.get(source.ligne);
    if (!ligne) continue;
    surcharges.set(cleSource(source), {
      description: ligne.description,
      ligne_dates: ligne.ligne_dates,
      quantite: ligne.quantite,
      prix_unitaire: ligne.prix_unitaire,
    });
  }
  const manuelles = lignes.filter((l) => l.manuelle).sort((a, b) => a.position - b.position);
  return { surcharges, manuelles };
}

/** Mois facturé sur papier : prestations du seul mois, aucune tardive reprise. */
export type ResultatDuplicataPapier = { brouillon: Brouillon; erreur: null } | { brouillon: null; erreur: string };

/**
 * Reconstitue la facture d'un mois entièrement antérieur à `facturer_depuis`
 * (donc facturé hors de l'application), pour en tirer un duplicata. Seules
 * les prestations datées dans le mois sont reprises : les mois précédents ont
 * eu leur propre facture papier. Rien n'est enregistré ni numéroté.
 */
export function construireDuplicataPapier(entree: EntreeGeneration): ResultatDuplicataPapier {
  const { periode, parametres } = entree;
  const fin = finDePeriode(periode);
  if (!parametres.facturer_depuis) {
    return { brouillon: null, erreur: "Aucune date de début de facturation : tous les mois sont facturés par l'application. Utilisez le duplicata de la facture émise." };
  }
  if (fin >= parametres.facturer_depuis) {
    return { brouillon: null, erreur: "Ce mois est facturé par l'application (il n'est pas antérieur à la date de début). Utilisez le duplicata de la facture émise." };
  }
  const brouillon = construireBrouillon({
    ...entree,
    parametres: { ...parametres, date_facture_mode: "dernier_jour_mois", tardives_mode: "reporter", facturer_depuis: periode },
    visites: entree.visites.filter((v) => v.date_visite >= periode && v.date_visite <= fin),
    prestations: entree.prestations.filter((p) => p.date_prestation >= periode && p.date_prestation <= fin),
  });
  if (!brouillon) return { brouillon: null, erreur: "Aucune visite terminée ni prestation de ce client dans ce mois." };
  return { brouillon, erreur: null };
}
