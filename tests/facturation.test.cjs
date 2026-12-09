// Facturation mensuelle : formats suisses et service pur (tests A et B de la
// spécification). Données fictives ou publiques uniquement.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-ts.cjs');
const F = load('src/lib/facturation/format.ts');
const S = load('src/lib/facturation/service.ts');

const parametres = { date_facture_mode: 'dernier_jour_mois', tardives_mode: 'reporter' };
const client = (extra = {}) => ({
  id: 'cli-villeneuve', nom: 'Commune de Villeneuve', case_postale: 'Case postale 16', rue: "Grand'Rue 1",
  npa: '1844', localite: 'Villeneuve', pays: 'Suisse', email_facturation: '', mode: 'forfait_par_visite',
  tarif_unitaire: 100, arrondi_minutes: 15, duree_visite_minutes: 60, actif: true, ...extra,
});
const chantier = (id, camac, projet, extra = {}) => ({
  id, client_id: 'cli-villeneuve', numero_camac: camac, nom: id, nature_travaux: projet,
  libelle_facture: null, tarif_facture: null, ...extra,
});

// Test A — novembre 2026, 100.00 CHF par visite, 9 dossiers, 19 visites.
const dossiersA = [
  ['d1', "239'228", [3, 24]],
  ['d2', "219'998 et 240’968", [16, 24]],
  ['d3', "220'358", [2, 16, 20]],
  ['d4', "243'613", [3, 16, 24, 30]],
  ['d5', "233'231", [24]],
  ['d6', "249'045", [20]],
  ['d7', "215'636", [3, 13, 24]],
  ['d8', '231’236', [2, 16]],
  ['d9', "239'192", [16]],
];
const entreeA = () => ({
  periode: '2026-11-01', aujourdhui: '2026-12-01', parametres, client: client(),
  chantiers: dossiersA.map(([id, camac]) => chantier(id, camac, `Projet ${id}`)),
  visites: dossiersA.flatMap(([id, , jours]) => jours.map((j) => ({
    id: `${id}-${j}`, chantier_id: id, date_visite: `2026-11-${String(j).padStart(2, '0')}`,
  }))),
  prestations: [],
});

test('Formats : montants, quantités, dates', () => {
  assert.equal(F.formatMontant(1900), "1'900.00");
  assert.equal(F.formatMontant(71.25), '71.25');
  assert.equal(F.formatMontant(1234567.5), "1'234'567.50");
  assert.equal(F.formatMontantQr(1900), '1 900.00');
  assert.equal(F.formatQuantite(4, 'forfait'), '4.00 forfait');
  assert.equal(F.formatQuantite(0.75, 'h'), '0.75 h');
  assert.equal(F.formatDate('2026-11-30'), '30.11.2026');
  assert.equal(F.formatDateLongue('2025-11-06'), '06 novembre 2025');
});

test('Dates groupées : 1, 2, n dates, plusieurs mois, doublons', () => {
  assert.equal(F.formatDatesGroupees(['2026-11-24']), '24.11.2026');
  assert.equal(F.formatDatesGroupees(['2026-11-24', '2026-11-03']), '03 et 24.11.2026');
  assert.equal(F.formatDatesGroupees(['2026-11-30', '2026-11-03', '2026-11-16', '2026-11-24']), '03, 16, 24 et 30.11.2026');
  assert.equal(F.formatDatesGroupees(['2026-11-03', '2026-11-03']), '03.11.2026');
  assert.equal(F.formatDatesGroupees(['2026-11-03', '2026-10-28', '2026-11-16']), '28.10.2026, 03 et 16.11.2026');
});

test('CAMAC : apostrophes droites ou typographiques, plusieurs numéros, espaces', () => {
  assert.equal(F.formatCamac("243'613"), "CAMAC 243'613");
  assert.equal(F.formatCamac('219\'998 et 240’968'), "CAMAC 219'998 et 240'968");
  assert.equal(F.formatCamac("239'192 et 214'780, 200'001"), "CAMAC 239'192, 214'780 et 200'001");
  assert.equal(F.formatCamac('450 000'), "CAMAC 450'000");
  assert.equal(F.formatCamac(null), '');
});

test('Périodes et fuseau de Zurich', () => {
  assert.equal(F.finDePeriode('2026-11-01'), '2026-11-30');
  assert.equal(F.finDePeriode('2028-02-01'), '2028-02-29');
  assert.equal(F.normaliserPeriode('2026-11'), '2026-11-01');
  assert.equal(F.normaliserPeriode('2026-13'), null);
  // 1er décembre 2026, 05:30 UTC = 06:30 à Zurich → mois facturé : novembre.
  assert.equal(F.moisPrecedent(new Date('2026-12-01T05:30:00Z')), '2026-11-01');
  // 31 décembre 23:30 UTC = 1er janvier 00:30 à Zurich → décembre.
  assert.equal(F.moisPrecedent(new Date('2026-12-31T23:30:00Z')), '2026-12-01');
  assert.equal(F.moisPrecedent(new Date('2027-01-15T12:00:00Z')), '2026-12-01');
});

test('Test A : une position par dossier, 19 visites, 1\'900.00 au 30.11.2026', () => {
  const b = S.construireBrouillon(entreeA());
  assert.equal(b.date_facture, '2026-11-30');
  assert.equal(b.total, 1900);
  assert.equal(F.formatMontant(b.total), "1'900.00");
  assert.equal(b.lignes.length, 9);
  const parCamac = Object.fromEntries(b.lignes.map((l) => [l.description.split(' - ')[0], l]));
  const attendu = {
    "CAMAC 239'228": ['03 et 24.11.2026', 2],
    "CAMAC 219'998 et 240'968": ['16 et 24.11.2026', 2],
    "CAMAC 220'358": ['02, 16 et 20.11.2026', 3],
    "CAMAC 243'613": ['03, 16, 24 et 30.11.2026', 4],
    "CAMAC 233'231": ['24.11.2026', 1],
    "CAMAC 249'045": ['20.11.2026', 1],
    "CAMAC 215'636": ['03, 13 et 24.11.2026', 3],
    "CAMAC 231'236": ['02 et 16.11.2026', 2],
    "CAMAC 239'192": ['16.11.2026', 1],
  };
  for (const [camac, [dates, quantite]] of Object.entries(attendu)) {
    const ligne = parCamac[camac];
    assert.ok(ligne, `position ${camac}`);
    assert.equal(ligne.ligne_dates, dates);
    assert.equal(ligne.quantite, quantite);
    assert.equal(ligne.unite, 'forfait');
    assert.equal(ligne.prix_unitaire, 100);
    assert.equal(ligne.montant, quantite * 100);
  }
  // Ordre déterministe : première visite du mois, puis numéro CAMAC.
  assert.deepEqual(b.lignes.map((l) => l.description.split(' - ')[0]), [
    "CAMAC 220'358", "CAMAC 231'236", "CAMAC 215'636", "CAMAC 239'228", "CAMAC 243'613",
    "CAMAC 219'998 et 240'968", "CAMAC 239'192", "CAMAC 249'045", "CAMAC 233'231",
  ]);
  // Chaque visite rattachée à sa position, aucune exclue.
  assert.equal(b.sources.length, 19);
  assert.ok(b.sources.every((s) => s.ligne >= 1 && s.ligne <= 9 && !s.exclue && !s.tardive));
});

test('Test B : horaire, prestation hors visite, 0.75 h × 95.00 = 71.25', () => {
  const chessel = client({ id: 'cli-chessel', nom: 'Commune de Chessel', case_postale: '', rue: "Rue de l'Ouchettaz 1", npa: '1846', localite: 'Chessel', mode: 'horaire', tarif_unitaire: 95 });
  const b = S.construireBrouillon({
    periode: '2025-11-01', aujourdhui: '2025-12-01', parametres, client: chessel, chantiers: [], visites: [],
    prestations: [{
      id: 'p1', client_id: 'cli-chessel', chantier_id: null, date_prestation: '2025-11-06', duree_minutes: 45, quantite: null,
      description: 'Contrôle du dossier transformation et agrandissement du bâtiment ECA numéro 85 sur la parcelle numéro 699 pour enquête publique',
    }],
  });
  assert.equal(b.lignes.length, 1);
  assert.equal(b.lignes[0].ligne_dates, '06 novembre 2025');
  assert.match(b.lignes[0].description, /^Contrôle du dossier transformation/);
  assert.equal(F.formatQuantite(b.lignes[0].quantite, b.lignes[0].unite), '0.75 h');
  assert.equal(b.lignes[0].prix_unitaire, 95);
  assert.equal(b.total, 71.25);
  assert.equal(b.date_facture, '2025-11-30');
});

test('Arrondi horaire au pas supérieur', () => {
  assert.equal(S.heuresArrondies(45, 15), 0.75);
  assert.equal(S.heuresArrondies(46, 15), 1);
  assert.equal(S.heuresArrondies(50, 30), 1);
  assert.equal(S.heuresArrondies(7, 6), 0.2);
  assert.equal(S.heuresArrondies(0, 15), 0);
  // Visites d'un client horaire : durée par défaut, cumulée par dossier.
  const b = S.construireBrouillon({ ...entreeA(), client: client({ mode: 'horaire', tarif_unitaire: 95, duree_visite_minutes: 50 }) });
  const ligne = b.lignes.find((l) => l.description.startsWith("CAMAC 243'613"));
  assert.equal(ligne.quantite, 3.5); // 4 × 50 min = 200 min → 210 min
  assert.equal(ligne.montant, 332.5);
});

test('Mois sans prestation, client inactif, dossier d\'un autre client : rien', () => {
  const e = entreeA();
  assert.equal(S.construireBrouillon({ ...e, visites: [] }), null);
  assert.equal(S.construireBrouillon({ ...e, client: client({ actif: false }) }), null);
  assert.equal(S.construireBrouillon({ ...e, chantiers: e.chantiers.map((c) => ({ ...c, client_id: 'autre' })) }), null);
  assert.equal(S.construireBrouillon({ ...e, client: client({ tarif_unitaire: 0 }) }), null);
  // Les visites postérieures au mois ne sont pas facturées.
  const decembre = S.construireBrouillon({ ...e, visites: [{ id: 'x', chantier_id: 'd1', date_visite: '2026-12-03' }] });
  assert.equal(decembre, null);
});

test('Prestation tardive : reportée sur le mois suivant avec sa date réelle', () => {
  const e = entreeA();
  const decembre = {
    ...e, periode: '2026-12-01',
    visites: [{ id: 'tard', chantier_id: 'd1', date_visite: '2026-11-28' }, { id: 'dec', chantier_id: 'd1', date_visite: '2026-12-02' }],
  };
  const reporte = S.construireBrouillon(decembre);
  assert.equal(reporte.lignes[0].ligne_dates, '28.11.2026, 02.12.2026');
  assert.equal(reporte.lignes[0].quantite, 2);
  assert.deepEqual(reporte.sources.map((s) => s.tardive), [true, false]);
  assert.deepEqual(reporte.alertes, []);
  const signale = S.construireBrouillon({ ...decembre, parametres: { ...parametres, tardives_mode: 'signaler' } });
  assert.equal(signale.alertes.length, 1);
  assert.match(signale.alertes[0], /28\.11\.2026/);
});

test('Surcharges : tarif par dossier, libellé, recomposition après exclusion', () => {
  const e = entreeA();
  e.chantiers[3] = { ...e.chantiers[3], tarif_facture: 120, libelle_facture: 'Halle industrielle' };
  const b = S.construireBrouillon(e);
  const ligne = b.lignes.find((l) => l.description.startsWith("CAMAC 243'613"));
  assert.equal(ligne.description, "CAMAC 243'613 - Halle industrielle");
  assert.equal(ligne.montant, 480);
  assert.equal(b.total, 1980);

  // Relecture : recomposer avec les surcharges reproduit le brouillon.
  const lignes = b.lignes.map((l, i) => ({ ...l, position: i + 1 }));
  const { surcharges, manuelles } = S.surchargesDepuisBrouillon(lignes, b.sources);
  const relu = S.composer({ client: client(), chantiers: e.chantiers, sources: b.sources, surcharges, manuelles });
  assert.deepEqual(relu.lignes, b.lignes);

  // Exclusion d'une visite : la position se recalcule (retouches de dates et
  // de quantité retirées par l'écran de revue), une position vide disparaît.
  const sources = b.sources.map((s) => (s.visite_id === 'd4-30' || s.visite_id === 'd5-24' ? { ...s, exclue: true } : s));
  const cle = 'c:d4';
  surcharges.set(cle, { ...surcharges.get(cle), quantite: undefined, ligne_dates: undefined });
  const apres = S.composer({ client: client(), chantiers: e.chantiers, sources, surcharges, manuelles });
  assert.equal(apres.lignes.length, 8);
  const d4 = apres.lignes.find((l) => l.description.startsWith("CAMAC 243'613"));
  assert.equal(d4.ligne_dates, '03, 16 et 24.11.2026');
  assert.equal(d4.quantite, 3);
  assert.equal(apres.total, 1980 - 120 - 100);
  assert.ok(apres.sources.filter((s) => s.exclue).every((s) => s.ligne === null));

  // Position manuelle ajoutée en fin de facture.
  const avecManuelle = S.composer({
    client: client(), chantiers: e.chantiers, sources, surcharges,
    manuelles: [{ chantier_id: null, ligne_dates: '', description: 'Séance de chantier', quantite: 1.5, unite: 'h', prix_unitaire: 95, montant: 0, manuelle: true }],
  });
  assert.equal(avecManuelle.lignes.at(-1).montant, 142.5);
  assert.equal(avecManuelle.total, apres.total + 142.5);
});

test('Montants : arrondi au centime sans erreur de flottant', () => {
  assert.equal(S.montantLigne(0.75, 95), 71.25);
  assert.equal(S.montantLigne(3, 33.33), 99.99);
  assert.equal(S.montantLigne(0.1, 0.2), 0.02);
  assert.equal(F.formatMontant(0.1 + 0.2), '0.30');
});

test('Date de début : l\'historique facturé hors application n\'est jamais repris', () => {
  const entree = entreeA();
  entree.periode = '2026-12-01';
  entree.visites.push({ id: 'dec-1', chantier_id: 'd1', date_visite: '2026-12-04' });
  const sans = S.construireBrouillon(entree);
  assert.equal(sans.sources.length, 20, 'sans date de début, novembre revient en tardive');
  entree.parametres = { ...entree.parametres, facturer_depuis: '2026-12-01' };
  const avec = S.construireBrouillon(entree);
  assert.equal(avec.sources.length, 1);
  assert.equal(avec.total, 100);
  assert.ok(avec.sources.every((x) => !x.tardive));
  entree.visites = entree.visites.filter((v) => v.id !== 'dec-1');
  assert.equal(S.construireBrouillon(entree), null, 'rien après la date de début : aucune facture');
});


test('Duplicata papier : mois antérieur à la date de début, prestations du seul mois', () => {
  const entree = entreeA();
  // Une visite d'octobre ne doit pas remonter : elle a eu sa propre facture papier.
  entree.visites.push({ id: 'oct', chantier_id: 'd1', date_visite: '2026-10-28' });
  entree.parametres = { ...parametres, facturer_depuis: '2026-12-01', date_facture_mode: 'date_generation', tardives_mode: 'signaler' };
  const r = S.construireDuplicataPapier(entree);
  assert.equal(r.erreur, null);
  assert.equal(r.brouillon.total, 1900);
  assert.equal(r.brouillon.date_facture, '2026-11-30');
  assert.equal(r.brouillon.sources.length, 19);
  assert.ok(r.brouillon.sources.every((s) => !s.tardive));
  assert.deepEqual(r.brouillon.alertes, []);
});

test('Duplicata papier : refusé pour un mois facturé par l\'application', () => {
  const entree = entreeA();
  entree.parametres = { ...parametres, facturer_depuis: '2026-11-15' };
  assert.match(S.construireDuplicataPapier(entree).erreur, /facturé par l'application/);
  entree.parametres = { ...parametres, facturer_depuis: null };
  assert.match(S.construireDuplicataPapier(entree).erreur, /Aucune date de début/);
  entree.parametres = { ...parametres, facturer_depuis: '2027-01-01' };
  entree.visites = [];
  assert.match(S.construireDuplicataPapier(entree).erreur, /Aucune visite/);
});
