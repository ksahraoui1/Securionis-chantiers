/** Version publiée du contrat de traitement des données (migration 076). */
export interface Contrat { version: number; empreinte: string; publie_le: string }

/** Même plafond que la contrainte de la base. */
export const TAILLE_MAX_CONTRAT = 3 * 1024 * 1024;

export const lienContrat = (empreinte: string) => `/api/inscription/contrat?empreinte=${empreinte}`;
