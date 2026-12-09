// Rendu PDF de la facture et de la QR-facture (tests A et B). L'IBAN est
// l'exemple public des Swiss Implementation Guidelines, jamais un compte réel.
// FACTURE_PDF_SORTIE=<dossier> conserve les PDF produits pour inspection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-ts.cjs');
const { PDFDocument } = require('pdf-lib');
const P = load('src/lib/facturation/pdf.tsx');
const Q = load('src/lib/facturation/qr.ts');
const S = load('src/lib/facturation/service.ts');

const emetteur = {
  emetteur_nom: 'BTP-UP', sous_titre: 'Santé et sécurité au travail / Inspection de chantier / Aide sur la Police des Constructions',
  rue: 'Rue de Pied-de-Ville 15', npa: '1896', localite: 'Vouvry', email: 'contact@example.test', telephone: '+41 00 000 00 00',
  mobile: '+41 00 000 00 00', banque: 'PostFinance AG', titulaire_compte: 'Titulaire Exemple', bic: 'POFICHBEXXX',
  iban: 'CH5800791123000889012', creancier_nom: 'Titulaire Exemple', creancier_rue: 'Rue de Pied-de-Ville 15',
  creancier_npa: '1896', creancier_localite: 'Vouvry', signataire: 'Signataire EXEMPLE', assujetti_tva: false,
};
const villeneuve = { nom: 'Commune de Villeneuve', case_postale: 'Case postale 16', rue: "Grand'Rue 1", npa: '1844', localite: 'Villeneuve', pays: 'Suisse' };
const projets = [
  ['d1', "239'228", [3, 24], 'Construction d\'une villa individuelle'],
  ['d2', "219'998 et 240'968", [16, 24], 'Démolition des bâtiments ECA 744 & B98. Regroupement des parcelles et construction de deux immeubles d\'habitation avec parking souterrain commun, aménagements extérieurs et places de stationnement.'],
  ['d3', "220'358", [2, 16, 20], 'Démolition de l\'habitation ECA n 1415. Construction de quatre villas mitoyennes avec couvert à voitures.'],
  ['d4', "243'613", [3, 16, 24, 30], 'Transformation et agrandissement d\'une halle industrielle : création d\'un niveau supplémentaire, nouveaux quais de chargement et mise en conformité incendie.'],
  ['d5', "233'231", [24], 'Construction de deux villas individuelles'],
  ['d6', "249'045", [20], 'Démolition du garage ECA n° 1292, création d\'un carport + 2 places de parc extérieures et aménagement d\'une terrasse sur dalle existante avec escalier extérieur.'],
  ['d7', "215'636", [3, 13, 24], 'Démolition du bâtiment existant ECA n°37 et construction d\'un immeuble de logements.'],
  ['d8', "231'236", [2, 16], 'Construction de 2 villas mitoyennes avec un garage de 2 places.'],
  ['d9', "239'192", [16], 'Suppression d\'un des deux niveaux de parking souterrain, réduction du nombre de logements.'],
];

function brouillonA() {
  return S.construireBrouillon({
    periode: '2026-11-01', aujourdhui: '2026-12-01',
    parametres: { date_facture_mode: 'dernier_jour_mois', tardives_mode: 'reporter' },
    client: { id: 'v', ...villeneuve, email_facturation: '', mode: 'forfait_par_visite', tarif_unitaire: 100, arrondi_minutes: 15, duree_visite_minutes: 60, actif: true },
    chantiers: projets.map(([id, camac, , projet]) => ({ id, client_id: 'v', numero_camac: camac, nom: id, nature_travaux: projet, libelle_facture: null, tarif_facture: null })),
    visites: projets.flatMap(([id, , jours]) => jours.map((j) => ({ id: `${id}${j}`, chantier_id: id, date_visite: `2026-11-${String(j).padStart(2, '0')}` }))),
    prestations: [],
  });
}

async function rendre(nom, facture) {
  const pdf = await P.genererPdfFacture(facture, null);
  if (process.env.FACTURE_PDF_SORTIE) fs.writeFileSync(path.join(process.env.FACTURE_PDF_SORTIE, nom), pdf);
  return PDFDocument.load(pdf);
}

test('Test A : 2 pages de facture + la page QR', async () => {
  const b = brouillonA();
  const doc = await rendre('test-a.pdf', {
    numero: 'RE-00060', provisoire: false, date_facture: b.date_facture, montant_total: b.total,
    emetteur, client: villeneuve, lignes: b.lignes,
  });
  assert.equal(doc.getPageCount(), 3);
});

test('Test B : 1 page de facture + la page QR, brouillon filigrané', async () => {
  const doc = await rendre('test-b.pdf', {
    numero: '', provisoire: true, date_facture: '2025-11-30', montant_total: 71.25, emetteur,
    client: { nom: 'Commune de Chessel', case_postale: '', rue: "Rue de l'Ouchettaz 1", npa: '1846', localite: 'Chessel', pays: 'Suisse' },
    lignes: [{ ligne_dates: '06 novembre 2025', description: 'Contrôle du dossier transformation et agrandissement du bâtiment ECA numéro 85 sur la parcelle numéro 699 pour enquête publique', quantite: 0.75, unite: 'h', prix_unitaire: 95, montant: 71.25 }],
  });
  assert.equal(doc.getPageCount(), 2);
});

test('QR-facture : données conformes, IBAN invalide refusé par la bibliothèque', async () => {
  const { SwissQRBill } = require('swissqrbill/pdf');
  const facture = { numero: 'RE-00061', provisoire: false, date_facture: '2026-11-30', montant_total: 1900, emetteur, client: villeneuve, lignes: [] };
  const data = Q.donneesQr(facture);
  assert.equal(data.creditor.address, 'Rue de Pied-de-Ville');
  assert.equal(data.creditor.buildingNumber, '15');
  assert.equal(data.debtor.address, "Grand'Rue");
  assert.equal(data.debtor.country, 'CH');
  assert.equal(data.additionalInformation, 'Facture RE-00061');
  assert.equal(data.reference, undefined);
  assert.doesNotThrow(() => new SwissQRBill(data));
  assert.throws(() => new SwissQRBill({ ...data, creditor: { ...data.creditor, account: 'CH5800791123000889013' } }));
  assert.equal(Q.codePays('Suisse'), 'CH');
  assert.deepEqual(Q.separerRue('Route d’Arvel 20'), { address: 'Route d’Arvel', buildingNumber: '20' });
  assert.deepEqual(Q.separerRue('Case postale 16'), { address: 'Case postale', buildingNumber: '16' });
  assert.deepEqual(Q.separerRue('Rue de la Cure'), { address: 'Rue de la Cure' });
});

test('Duplicata : titre et filigrane marqués, page QR jointe dans les deux cas', async () => {
  const b = brouillonA();
  const base = {
    numero: 'RE-00060', provisoire: false, date_facture: b.date_facture, montant_total: b.total,
    emetteur, client: villeneuve, lignes: b.lignes,
  };
  const aPayer = await rendre('duplicata-emise.pdf', { ...base, duplicata: { imprime_le: '2026-12-09' } });
  assert.equal(aPayer.getPageCount(), 3);
  assert.equal(aPayer.getTitle(), 'Duplicata facture RE-00060');
  const papier = await rendre('duplicata-papier.pdf', {
    ...base, numero: 'RE-00045', duplicata: { imprime_le: '2026-12-09', mention: 'Reconstitué depuis les prestations enregistrées.' },
  });
  assert.equal(papier.getPageCount(), 3);
  assert.equal(papier.getTitle(), 'Duplicata facture RE-00045');
});

test('Numérotation : toutes les pages, page QR comprise', async () => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const b = brouillonA();
  const pdf = await P.genererPdfFacture({
    numero: 'RE-00060', provisoire: false, date_facture: b.date_facture, montant_total: b.total,
    emetteur, client: villeneuve, lignes: b.lignes,
  }, null);
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  const numeros = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    numeros.push(items.map((x) => x.str).find((s) => /^Page \d+ de \d+$/.test(s)));
  }
  assert.deepEqual(numeros, ['Page 1 de 3', 'Page 2 de 3', 'Page 3 de 3']);
});
