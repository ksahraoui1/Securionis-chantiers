// Types partagés de la facturation (service pur, routes, rendu PDF).

export type ModeFacturation = "forfait_par_visite" | "horaire";
export type StatutFacture = "brouillon" | "emise" | "payee" | "annulee";

export interface ClientFacturation {
  id: string;
  nom: string;
  case_postale: string;
  rue: string;
  npa: string;
  localite: string;
  pays: string;
  email_facturation: string;
  mode: ModeFacturation;
  tarif_unitaire: number;
  arrondi_minutes: number;
  duree_visite_minutes: number;
  actif: boolean;
}

export interface ChantierFacturation {
  id: string;
  client_id: string | null;
  numero_camac: string | null;
  nom: string | null;
  nature_travaux: string | null;
  libelle_facture: string | null;
  tarif_facture: number | null;
}

export interface VisiteFacturable {
  id: string;
  chantier_id: string;
  date_visite: string;
}

export interface PrestationFacturable {
  id: string;
  client_id: string;
  chantier_id: string | null;
  date_prestation: string;
  description: string;
  duree_minutes: number | null;
  quantite: number | null;
}

export interface ParametresGeneration {
  date_facture_mode: "dernier_jour_mois" | "date_generation";
  tardives_mode: "reporter" | "signaler";
  /**
   * Première date facturable (`AAAA-MM-JJ`), ou `null`. Ce qui précède a été
   * facturé hors de l'application et n'est jamais repris, même en tardive.
   */
  facturer_depuis?: string | null;
}

/** Une prestation (visite ou prestation libre) rattachée au brouillon. */
export interface SourceBrouillon {
  visite_id: string | null;
  prestation_id: string | null;
  chantier_id: string | null;
  date_source: string;
  /** Durée retenue (mode horaire) ; `null` en mode forfait. */
  duree_minutes: number | null;
  exclue: boolean;
  tardive: boolean;
  /** Numéro de position (1…n) ; `null` si exclue. */
  ligne: number | null;
  /** Description propre d'une prestation libre. */
  description?: string | null;
  quantite?: number | null;
}

export interface LigneBrouillon {
  chantier_id: string | null;
  ligne_dates: string;
  description: string;
  quantite: number;
  unite: string;
  prix_unitaire: number;
  montant: number;
  manuelle: boolean;
}

export interface Brouillon {
  client_id: string;
  periode: string;
  date_facture: string;
  lignes: LigneBrouillon[];
  sources: SourceBrouillon[];
  total: number;
  alertes: string[];
}

/** Paramètres de l'émetteur, tels que stockés (et figés dans le snapshot). */
export interface Emetteur {
  emetteur_nom: string;
  sous_titre: string;
  rue: string;
  npa: string;
  localite: string;
  email: string;
  telephone: string;
  mobile: string;
  banque: string;
  titulaire_compte: string;
  bic: string;
  iban: string;
  creancier_nom: string;
  creancier_rue: string;
  creancier_npa: string;
  creancier_localite: string;
  signataire: string;
  assujetti_tva: boolean;
}

/** Ce dont le rendu PDF a besoin, brouillon ou facture émise. */
export interface DocumentFacture {
  numero: string;
  provisoire: boolean;
  date_facture: string;
  montant_total: number;
  emetteur: Emetteur;
  client: Pick<ClientFacturation, "nom" | "case_postale" | "rue" | "npa" | "localite" | "pays">;
  lignes: Array<Pick<LigneBrouillon, "ligne_dates" | "description" | "quantite" | "unite" | "prix_unitaire" | "montant">>;
  /**
   * Duplicata : copie marquée, jamais archivée ni numérotée par l'application.
   * `mention` précise son origine (facture papier reconstituée, par exemple).
   */
  duplicata?: { imprime_le: string; mention?: string } | null;
  /** Sans page QR : facture déjà payée, ou reconstituée hors de l'application. */
  sans_qr?: boolean;
}
