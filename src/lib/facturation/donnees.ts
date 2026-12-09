// Accès aux données de la facturation, côté serveur.
//
// Lecture : client utilisateur (RLS : administrateur, MFA, entreprise) pour
// tout ce qui vient d'un écran ; client de service uniquement pour la tâche
// planifiée, toujours filtré explicitement par entreprise.
// Écriture : exclusivement par les procédures de la migration 069.
import type { SupabaseClient } from "@supabase/supabase-js";
import { aujourdhuiZurich, finDePeriode, formatDate } from "@/lib/facturation/format";
import { construireBrouillon, construireDuplicataPapier } from "@/lib/facturation/service";
import type {
  ChantierFacturation, ClientFacturation, DocumentFacture, Emetteur, LigneBrouillon,
  ParametresGeneration, PrestationFacturable, SourceBrouillon, StatutFacture, VisiteFacturable,
} from "@/lib/facturation/types";

export const COLONNES_CLIENT = "id, nom, case_postale, rue, npa, localite, pays, email_facturation, mode, tarif_unitaire, arrondi_minutes, duree_visite_minutes, actif";

export interface ParametresFacturation extends Emetteur, ParametresGeneration {
  entreprise_id: string;
  prefixe_numero: string;
  prochain_numero: number;
  generation_auto: boolean;
  email_notification: string;
}

export const PARAMETRES_VIDES: Omit<ParametresFacturation, "entreprise_id"> = {
  emetteur_nom: "", sous_titre: "", rue: "", npa: "", localite: "", email: "", telephone: "", mobile: "",
  banque: "", titulaire_compte: "", bic: "", iban: "", creancier_nom: "", creancier_rue: "", creancier_npa: "",
  creancier_localite: "", signataire: "", assujetti_tva: false, prefixe_numero: "RE-", prochain_numero: 1,
  date_facture_mode: "dernier_jour_mois", tardives_mode: "reporter", facturer_depuis: null, generation_auto: true, email_notification: "",
};

const nombre = (v: unknown) => (v == null ? null : Number(v));

function normaliserClient(ligne: Record<string, unknown>): ClientFacturation {
  return { ...(ligne as unknown as ClientFacturation), tarif_unitaire: Number(ligne.tarif_unitaire) };
}

export async function chargerParametres(sb: SupabaseClient, entrepriseId: string): Promise<ParametresFacturation> {
  const { data, error } = await sb.from("facturation_parametres").select("*").eq("entreprise_id", entrepriseId).maybeSingle();
  if (error) throw new Error(`Paramètres de facturation illisibles : ${error.message}`);
  return { ...PARAMETRES_VIDES, ...(data ?? {}), entreprise_id: entrepriseId } as ParametresFacturation;
}

export interface ResultatGeneration {
  periode: string;
  creees: Array<{ client_id: string; client: string; facture_id: string; total: number; lignes: number; alertes: string[] }>;
  existantes: Array<{ client_id: string; client: string; facture_id: string }>;
  sansClient: Array<{ chantier_id: string; libelle: string; visites: number }>;
  erreurs: Array<{ client: string; message: string }>;
}

/**
 * Génère les brouillons d'un mois pour tous les clients actifs. Idempotent :
 * un client qui a déjà sa facture du mois est compté dans `existantes`, et une
 * visite déjà rattachée à une facture n'est jamais reprise.
 */
export async function genererBrouillons(
  sb: SupabaseClient,
  options: { entrepriseId: string; periode: string; mode: "manuel" | "automatique"; maintenant?: Date },
): Promise<ResultatGeneration> {
  const { entrepriseId, periode, mode } = options;
  const fin = finDePeriode(periode);
  const parametres = await chargerParametres(sb, entrepriseId);
  const resultat: ResultatGeneration = { periode, creees: [], existantes: [], sansClient: [], erreurs: [] };

  const [clientsR, chantiersR, dejaR] = await Promise.all([
    sb.from("clients").select(COLONNES_CLIENT).eq("entreprise_id", entrepriseId).eq("actif", true),
    sb.from("chantiers").select("id, client_id, numero_camac, nom, nature_travaux, libelle_facture, tarif_facture").eq("entreprise_id", entrepriseId),
    sb.from("factures").select("id, client_id").eq("entreprise_id", entrepriseId).eq("periode", periode).eq("type", "facture").neq("statut", "annulee"),
  ]);
  for (const r of [clientsR, chantiersR, dejaR]) if (r.error) throw new Error(`Lecture impossible : ${r.error.message}`);
  const clients = (clientsR.data ?? []).map(normaliserClient);
  const chantiers = (chantiersR.data ?? []).map((c) => ({ ...c, tarif_facture: nombre(c.tarif_facture) })) as ChantierFacturation[];
  const deja = new Map((dejaR.data ?? []).map((f) => [f.client_id as string, f.id as string]));

  const idsChantiers = chantiers.map((c) => c.id);
  const visitesR = idsChantiers.length === 0 ? { data: [], error: null } : await sb.from("visites")
    .select("id, chantier_id, date_visite").eq("statut", "terminee").lte("date_visite", fin).in("chantier_id", idsChantiers);
  const prestationsR = await sb.from("prestations")
    .select("id, client_id, chantier_id, date_prestation, description, duree_minutes, quantite")
    .eq("entreprise_id", entrepriseId).lte("date_prestation", fin);
  if (visitesR.error) throw new Error(`Visites illisibles : ${visitesR.error.message}`);
  if (prestationsR.error) throw new Error(`Prestations illisibles : ${prestationsR.error.message}`);

  // Déjà facturées (ou exclues) : présentes dans facture_sources.
  const sourcesR = await sb.from("facture_sources").select("visite_id, prestation_id, factures!inner(entreprise_id)").eq("factures.entreprise_id", entrepriseId);
  if (sourcesR.error) throw new Error(`Rattachements illisibles : ${sourcesR.error.message}`);
  const prises = new Set((sourcesR.data ?? []).flatMap((s) => [s.visite_id, s.prestation_id]).filter(Boolean) as string[]);

  const visites = ((visitesR.data ?? []) as VisiteFacturable[]).filter((v) => !prises.has(v.id));
  const prestations = ((prestationsR.data ?? []) as PrestationFacturable[])
    .filter((p) => !prises.has(p.id))
    .map((p) => ({ ...p, quantite: nombre(p.quantite) }));

  // Visites à facturer sur des dossiers sans client : signalées, jamais perdues.
  const parChantier = new Map(chantiers.map((c) => [c.id, c]));
  const orphelines = new Map<string, number>();
  for (const v of visites) {
    const c = parChantier.get(v.chantier_id);
    if (c && !c.client_id && v.date_visite >= periode) orphelines.set(c.id, (orphelines.get(c.id) ?? 0) + 1);
  }
  for (const [id, nb] of orphelines) {
    const c = parChantier.get(id)!;
    resultat.sansClient.push({ chantier_id: id, libelle: c.nom ?? c.numero_camac ?? id, visites: nb });
  }

  const aujourdhui = aujourdhuiZurich(options.maintenant);
  for (const client of clients) {
    if (deja.has(client.id)) {
      resultat.existantes.push({ client_id: client.id, client: client.nom, facture_id: deja.get(client.id)! });
      continue;
    }
    const brouillon = construireBrouillon({ periode, aujourdhui, parametres, client, chantiers, visites, prestations });
    if (!brouillon) continue;
    const args = {
      p_client: client.id, p_periode: periode, p_date_facture: brouillon.date_facture,
      p_lignes: brouillon.lignes, p_sources: brouillon.sources.map(sourcePourRpc), p_alertes: brouillon.alertes,
    };
    const { data, error } = mode === "automatique"
      ? await sb.rpc("enregistrer_brouillon_facture_service", { p_entreprise: entrepriseId, ...args })
      : await sb.rpc("enregistrer_brouillon_facture", args);
    if (error) {
      resultat.erreurs.push({ client: client.nom, message: error.message });
      continue;
    }
    const retour = data as { facture_id: string; cree: boolean };
    if (retour.cree) {
      resultat.creees.push({ client_id: client.id, client: client.nom, facture_id: retour.facture_id, total: brouillon.total, lignes: brouillon.lignes.length, alertes: brouillon.alertes });
    } else {
      resultat.existantes.push({ client_id: client.id, client: client.nom, facture_id: retour.facture_id });
    }
  }
  return resultat;
}

/** Forme attendue par les procédures SQL : position plutôt qu'identifiant de ligne. */
export function sourcePourRpc(s: SourceBrouillon) {
  return {
    visite_id: s.visite_id, prestation_id: s.prestation_id, date_source: s.date_source,
    duree_minutes: s.duree_minutes, exclue: s.exclue, tardive: s.tardive, ligne: s.ligne,
  };
}

export interface FactureChargee {
  id: string;
  entreprise_id: string;
  client_id: string;
  periode: string;
  statut: StatutFacture;
  numero: string | null;
  date_facture: string;
  montant_total: number;
  revision: number;
  alertes: string[];
  origine: string;
  snapshot: Record<string, unknown> | null;
  pdf_path: string | null;
  pdf_sha256: string | null;
  emise_le: string | null;
  payee_le: string | null;
  annulee_le: string | null;
  motif_annulation: string | null;
  email_envoye_le: string | null;
  email_destinataire: string | null;
  client: ClientFacturation;
  lignes: Array<LigneBrouillon & { id: string; position: number }>;
  sources: Array<SourceBrouillon & { id: string; date_label?: string }>;
}

export async function chargerFacture(sb: SupabaseClient, id: string): Promise<FactureChargee | null> {
  const { data, error } = await sb.from("factures")
    .select(`id, entreprise_id, client_id, periode, statut, numero, date_facture, montant_total, revision, alertes, origine, snapshot,
      pdf_path, pdf_sha256, emise_le, payee_le, annulee_le, motif_annulation, email_envoye_le, email_destinataire,
      clients(${COLONNES_CLIENT}),
      facture_lignes(id, position, chantier_id, ligne_dates, description, quantite, unite, prix_unitaire, montant, manuelle),
      facture_sources(id, ligne_id, visite_id, prestation_id, date_source, duree_minutes, exclue, tardive)`)
    .eq("id", id).maybeSingle();
  if (error) throw new Error(`Facture illisible : ${error.message}`);
  if (!data) return null;
  const lignes = ((data.facture_lignes ?? []) as Array<Record<string, unknown>>)
    .map((l) => ({ ...l, quantite: Number(l.quantite), prix_unitaire: Number(l.prix_unitaire), montant: Number(l.montant) }) as unknown as LigneBrouillon & { id: string; position: number })
    .sort((a, b) => a.position - b.position);
  const positionParLigne = new Map(lignes.map((l) => [l.id, l.position]));

  // Chantier des visites et description des prestations, pour la revue.
  const brutes = (data.facture_sources ?? []) as Array<Record<string, unknown>>;
  const idsVisites = brutes.map((s) => s.visite_id).filter(Boolean) as string[];
  const idsPrestations = brutes.map((s) => s.prestation_id).filter(Boolean) as string[];
  const [visitesR, prestationsR] = await Promise.all([
    idsVisites.length ? sb.from("visites").select("id, chantier_id").in("id", idsVisites) : Promise.resolve({ data: [], error: null }),
    idsPrestations.length ? sb.from("prestations").select("id, chantier_id, description, quantite").in("id", idsPrestations) : Promise.resolve({ data: [], error: null }),
  ]);
  const chantierVisite = new Map(((visitesR.data ?? []) as Array<{ id: string; chantier_id: string }>).map((v) => [v.id, v.chantier_id]));
  const prestation = new Map(((prestationsR.data ?? []) as Array<{ id: string; chantier_id: string | null; description: string; quantite: number | null }>).map((p) => [p.id, p]));
  const sources = brutes.map((s) => {
    const p = s.prestation_id ? prestation.get(s.prestation_id as string) : undefined;
    return {
      id: s.id as string,
      visite_id: (s.visite_id as string) ?? null,
      prestation_id: (s.prestation_id as string) ?? null,
      chantier_id: s.visite_id ? (chantierVisite.get(s.visite_id as string) ?? null) : (p?.chantier_id ?? null),
      date_source: s.date_source as string,
      duree_minutes: (s.duree_minutes as number) ?? null,
      exclue: Boolean(s.exclue),
      tardive: Boolean(s.tardive),
      ligne: s.ligne_id ? (positionParLigne.get(s.ligne_id as string) ?? null) : null,
      description: p?.description ?? null,
      quantite: p?.quantite == null ? null : Number(p.quantite),
    };
  }).sort((a, b) => (a.date_source < b.date_source ? -1 : a.date_source > b.date_source ? 1 : 0));

  return {
    ...(data as unknown as FactureChargee),
    montant_total: Number(data.montant_total),
    alertes: (data.alertes ?? []) as string[],
    client: normaliserClient(data.clients as unknown as Record<string, unknown>),
    lignes,
    sources,
  };
}

/**
 * Données du rendu. Facture émise : uniquement le snapshot figé à l'émission.
 * Brouillon : paramètres et client du moment, numéro provisoire.
 */
export function documentDepuisFacture(facture: FactureChargee, parametres: ParametresFacturation | null): DocumentFacture {
  if (facture.statut !== "brouillon" && facture.snapshot) {
    const s = facture.snapshot as {
      numero: string; date_facture: string; montant_total: number | string;
      emetteur: Emetteur; client: DocumentFacture["client"]; lignes: DocumentFacture["lignes"];
    };
    return {
      numero: s.numero, provisoire: false, date_facture: s.date_facture, montant_total: Number(s.montant_total),
      emetteur: s.emetteur, client: s.client,
      lignes: s.lignes.map((l) => ({ ...l, quantite: Number(l.quantite), prix_unitaire: Number(l.prix_unitaire), montant: Number(l.montant) })),
    };
  }
  return {
    numero: "", provisoire: true, date_facture: facture.date_facture, montant_total: facture.montant_total,
    emetteur: parametres ?? (PARAMETRES_VIDES as Emetteur), client: facture.client, lignes: facture.lignes,
  };
}

/**
 * Duplicata d'un mois facturé sur papier (antérieur à `facturer_depuis`) :
 * reconstitué depuis les visites et prestations du mois, avec le numéro de la
 * facture papier. Lecture seule : rien n'est enregistré, aucun numéro de la
 * série n'est consommé, pas de QR (le paiement passe par l'original).
 */
export async function chargerDuplicataPapier(
  sb: SupabaseClient,
  options: { entrepriseId: string; clientId: string; periode: string; numero: string; dateFacture: string | null; maintenant?: Date },
): Promise<{ document: DocumentFacture; client: string; erreur: null } | { document: null; client: null; erreur: string }> {
  const { entrepriseId, clientId, periode } = options;
  const fin = finDePeriode(periode);
  const parametres = await chargerParametres(sb, entrepriseId);
  const [clientR, chantiersR] = await Promise.all([
    sb.from("clients").select(COLONNES_CLIENT).eq("entreprise_id", entrepriseId).eq("id", clientId).maybeSingle(),
    sb.from("chantiers").select("id, client_id, numero_camac, nom, nature_travaux, libelle_facture, tarif_facture").eq("entreprise_id", entrepriseId).eq("client_id", clientId),
  ]);
  if (clientR.error) throw new Error(`Client illisible : ${clientR.error.message}`);
  if (chantiersR.error) throw new Error(`Dossiers illisibles : ${chantiersR.error.message}`);
  if (!clientR.data) return { document: null, client: null, erreur: "Client introuvable." };
  // Un client désactivé depuis garde son historique : le duplicata reste possible.
  const client = { ...normaliserClient(clientR.data as Record<string, unknown>), actif: true };
  const chantiers = (chantiersR.data ?? []).map((c) => ({ ...c, tarif_facture: nombre(c.tarif_facture) })) as ChantierFacturation[];

  const ids = chantiers.map((c) => c.id);
  const [visitesR, prestationsR, sourcesR] = await Promise.all([
    ids.length === 0 ? Promise.resolve({ data: [], error: null }) : sb.from("visites")
      .select("id, chantier_id, date_visite").eq("statut", "terminee").gte("date_visite", periode).lte("date_visite", fin).in("chantier_id", ids),
    sb.from("prestations").select("id, client_id, chantier_id, date_prestation, description, duree_minutes, quantite")
      .eq("entreprise_id", entrepriseId).eq("client_id", clientId).gte("date_prestation", periode).lte("date_prestation", fin),
    sb.from("facture_sources").select("visite_id, prestation_id, factures!inner(entreprise_id)").eq("factures.entreprise_id", entrepriseId),
  ]);
  for (const r of [visitesR, prestationsR, sourcesR]) if (r.error) throw new Error(`Lecture impossible : ${r.error.message}`);
  // Une prestation déjà portée par une facture de l'application n'a rien à faire sur un duplicata papier.
  const prises = new Set(((sourcesR.data ?? []) as Array<{ visite_id: string | null; prestation_id: string | null }>)
    .flatMap((s) => [s.visite_id, s.prestation_id]).filter(Boolean) as string[]);

  const resultat = construireDuplicataPapier({
    periode, aujourdhui: aujourdhuiZurich(options.maintenant), parametres, client, chantiers,
    visites: ((visitesR.data ?? []) as VisiteFacturable[]).filter((v) => !prises.has(v.id)),
    prestations: ((prestationsR.data ?? []) as PrestationFacturable[]).filter((p) => !prises.has(p.id)).map((p) => ({ ...p, quantite: nombre(p.quantite) })),
  });
  if (!resultat.brouillon) return { document: null, client: null, erreur: resultat.erreur };
  return {
    client: client.nom,
    erreur: null,
    document: {
      numero: options.numero,
      provisoire: false,
      date_facture: options.dateFacture ?? resultat.brouillon.date_facture,
      montant_total: resultat.brouillon.total,
      emetteur: parametres,
      client,
      lignes: resultat.brouillon.lignes,
      duplicata: {
        imprime_le: aujourdhuiZurich(options.maintenant),
        mention: "Reconstitué depuis les prestations enregistrées. Ne remplace pas l'original et n'appelle aucun nouveau paiement.",
      },
      sans_qr: true,
    },
  };
}

/** Duplicata d'une facture émise : son snapshot figé, marqué ; QR seulement si elle reste à payer. */
export function documentDuplicata(facture: FactureChargee, maintenant?: Date): DocumentFacture {
  const document = documentDepuisFacture(facture, null);
  return {
    ...document,
    duplicata: {
      imprime_le: aujourdhuiZurich(maintenant),
      mention: facture.statut === "payee" ? `Facture payée${facture.payee_le ? ` le ${formatDate(facture.payee_le)}` : ""}.` : undefined,
    },
    sans_qr: facture.statut !== "emise",
  };
}
