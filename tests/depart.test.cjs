const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const JSZip = require('jszip');
const load = require('./load-ts.cjs');

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://essai.supabase.co';
const migration = fs.readFileSync(path.join(__dirname, '../supabase/migrations/075_depart_entreprise.sql'), 'utf8');
const E1 = 'e1000000-0000-4000-8000-000000000001';

const charger = () => load('src/lib/entreprise/export.ts');
const LIGNES = {
  entreprises: [{ id: 'e', nom: 'Alpha' }], profiles: [{ id: 'p', nom: 'Alice', email: 'a@alpha.test', role: 'administrateur' }],
  chantiers: [{ id: 'c', nom: 'Chantier é', adresse: 'A' }], visites: [{ id: 'v', chantier_id: 'c', inspecteur_id: 'p', date_visite: '2026-12-01', statut: 'terminee', rapport_url: 'c/v.pdf' }],
  points_controle: [{ id: 'o', intitule: 'Garde-corps', base_legale: 'OTConst' }], reponses: [{ id: 'r', visite_id: 'v', point_controle_id: 'o', valeur: 'non_conforme', remarque: '=1+1', photos: ['https://essai.supabase.co/storage/v1/object/public/visite-photos/c/v/r/x.jpg'] }],
  ecarts: [{ id: 'n', numero: 1, chantier_id: 'c', reponse_id: 'r', description: 'Vide', statut: 'ouvert' }],
};
const base = (panne) => ({ rpc: async (_nom, { p_table }) => p_table === panne ? { data: null, error: { message: 'panne' } } : { data: LIGNES[p_table] ?? [], error: null } });
const stockage = (fichiers, vus = []) => ({ storage: { from: (b) => ({ download: async (c) => { vus.push(c); const o = fichiers[`${b}/${c}`]; return o ? { data: new Blob([o]), error: null } : { data: null, error: { message: 'absent' } }; } }) } });
const lire = async (flux) => JSZip.loadAsync(Buffer.from(await new Response(flux).arrayBuffer()));

test('Export : toutes les tables exportables de la base, ni plus ni moins', () => {
  const lignes = [...migration.matchAll(/^\s+\(\d+, '(\w+)',.*, (true|false)\),?$/gm)];
  assert(lignes.length > 30);
  assert.deepEqual([...charger().TABLES_EXPORTEES].sort(), lignes.filter((l) => l[2] === 'true').map((l) => l[1]).sort());
});

test('Export : archive complète, lisible, contrôle en dernier', async () => {
  const bilans = [];
  const fichiers = [{ bucket: 'rapports', chemin: 'c/v.pdf', taille: 3 }, { bucket: 'visite-photos', chemin: 'c/v/r/x.jpg', taille: 4 }];
  const zip = await lire(await charger().construireExport({ supabase: base(), service: stockage({ 'rapports/c/v.pdf': 'PDF', 'visite-photos/c/v/r/x.jpg': 'JPEG' }), fichiers, partie: 1, parties: 1, termine: async (b) => { bilans.push(b); } }));
  assert.equal(await zip.file('fichiers/rapports/c/v.pdf').async('string'), 'PDF');
  assert.equal(await zip.file('fichiers/visite-photos/c/v/r/x.jpg').async('string'), 'JPEG');
  assert.match(await zip.file('controle.txt').async('string'), /^EXPORT COMPLET/);
  assert.equal(Object.keys(zip.files).filter((f) => !zip.files[f].dir).at(-1), 'controle.txt');
  assert.deepEqual(bilans, [{ fichiers: 2, manquants: 0 }]);
  for (const t of charger().TABLES_EXPORTEES) assert.deepEqual(JSON.parse(await zip.file(`donnees/${t}.json`).async('string')), LIGNES[t] ?? []);
  const ExcelJS = require('exceljs'); const x = new ExcelJS.Workbook(); await x.xlsx.load(await zip.file('donnees.xlsx').async('nodebuffer'));
  const reponse = x.getWorksheet('Réponses').getRow(2).values;
  assert.deepEqual(reponse.slice(1), ['Chantier é', '01.12.2026', 'Garde-corps', 'OTConst', 'Non conforme', '=1+1', 'fichiers/visite-photos/c/v/r/x.jpg']);
  assert.equal(x.getWorksheet('Réponses').getRow(2).getCell(6).type, ExcelJS.ValueType.String, 'un texte n’est jamais une formule');
  assert.equal(x.getWorksheet('Visites').getRow(2).getCell(7).value, 'fichiers/rapports/c/v.pdf');
});

test('Export : fichier illisible ou tronqué signalé, table en panne sans fausse archive', async () => {
  const bilans = [];
  const options = (supabase, partie = 1) => ({ supabase, service: stockage({ 'rapports/court': 'ab' }), partie, parties: 2, termine: async (b) => { bilans.push(b); },
    fichiers: [{ bucket: 'rapports', chemin: 'court', taille: 9 }, { bucket: 'rapports', chemin: 'absent', taille: 1 }] });
  const { construireExport } = charger(), erreur = console.error; console.error = () => {};
  try {
    const zip = await lire(await construireExport(options(base(), 2)));
    const controle = await zip.file('controle.txt').async('string');
    assert(/^EXPORT INCOMPLET : 2/.test(controle) && controle.includes('fichiers/rapports/court') && controle.includes('fichiers/rapports/absent'));
    assert(!zip.file('donnees.xlsx'), 'les données sont dans la première partie');
    assert.deepEqual(bilans.pop(), { fichiers: 0, manquants: 2 });
    await assert.rejects(construireExport(options(base('reponses'))), /reponses/);
    await assert.rejects(async () => lire(await construireExport(options(base('audit_logs')))), 'le téléchargement échoue, il ne se termine pas proprement');
    assert.equal(bilans.length, 0);
  } finally { console.error = erreur; }
});

test('Export : un fichier à la fois, au rythme du téléchargement', async () => {
  const vus = [], gros = Buffer.alloc(2_000_000, 1);
  const fichiers = Array.from({ length: 30 }, (_, i) => ({ bucket: 'rapports', chemin: `f${i}`, taille: gros.length }));
  const flux = await charger().construireExport({ supabase: base(), service: stockage(Object.fromEntries(fichiers.map((f) => [`rapports/${f.chemin}`, gros])), vus), fichiers, partie: 2, parties: 2, termine: async () => {} });
  const lecteur = flux.getReader(); await lecteur.read(); await new Promise((r) => setTimeout(r, 200));
  assert(vus.length <= 8, `${vus.length} fichiers lus d’avance`);
  await lecteur.cancel();
});

test('Export : découpage en parties sans perte', () => {
  const { decouper } = charger();
  const f = [5, 5, 12, 1, 9, null].map((taille, i) => ({ bucket: 'b', chemin: `${i}`, taille }));
  assert.deepEqual(decouper(f, 10).map((p) => p.map((x) => x.chemin).join('')), ['01', '2', '345']);
  assert.deepEqual(decouper([]), [[]]);
});

const avis = (type, adresses = ['a@alpha.test']) => ({ entreprise_id: E1, nom: 'Alpha <b>', type, le: '2027-03-12T00:00:00Z', adresses });
test('Avis : marqué seulement une fois l’email accepté', async () => {
  for (const [liste, panne, attendu] of [[[avis('avertissement')], null, ['avertissement']], [[avis('avertissement')], 'refus', []], [[avis('avertissement', []), avis('annonce')], null, ['annonce']]]) {
    const marques = [], messages = [], erreur = console.error; console.error = () => {};
    const { notifierDeparts } = load('src/lib/entreprise/depart.ts', {
      resend: { Resend: class { emails = { send: async (m) => { messages.push(m); return panne ? { error: { message: panne } } : { data: {}, error: null }; } }; } },
      '@/lib/env': { getResendApiKey: () => 'x', getResendFromEmail: () => 'no@app.test', getAppUrl: () => 'https://app.test' },
      '@/lib/supabase/server': { createServiceClient: async () => ({ rpc: async (n, p) => { if (n === 'departs_a_notifier') return { data: liste, error: null }; marques.push(p.p_type); return { error: null }; } }) },
    });
    const bilan = await notifierDeparts(); console.error = erreur;
    assert.deepEqual(marques, attendu); assert.equal(bilan.erreurs, liste.length - attendu.length);
    for (const m of messages) assert(m.html.includes('12 mars 2027') && m.html.includes('Alpha &lt;b&gt;') && !m.html.includes('<b>'));
  }
});

test('Fichiers : retrait par lots, arrêt si le stockage n’efface rien', async () => {
  for (const efface of [true, false]) {
    let reste = Array.from({ length: 250 }, (_, i) => ({ bucket: i % 2 ? 'rapports' : 'ecart-preuves', chemin: `${i}` })), appels = 0;
    const { viderFichiersDetruits } = load('src/lib/entreprise/depart.ts', { '@/lib/email/depart': {}, '@/lib/supabase/server': { createServiceClient: async () => ({
      rpc: async (n, p) => { assert.equal(n, 'fichiers_a_detruire'); return { data: reste.slice(0, p.p_limite), error: null }; },
      storage: { from: (b) => ({ remove: async (c) => { appels++; if (efface) reste = reste.filter((f) => f.bucket !== b || !c.includes(f.chemin)); return { error: null }; } }) } }) } });
    assert.equal(await viderFichiersDetruits(), efface ? 0 : 100);
    assert(appels <= 6);
  }
});

test('Destruction : confirmation refusée, rien n’est appelé ensuite', async () => {
  const route = (refus, actions) => load('src/app/api/plateforme/destruction/route.ts', {
    '@/lib/supabase/server': { createClient: async () => ({ rpc: async (n) => { actions.push(n); return { error: refus ? { message: refus } : null }; } }), createServiceClient: async () => ({ rpc: async (n) => { actions.push(n); return { data: { adresses: ['a@alpha.test'], nom: 'Alpha' }, error: null }; } }) },
    '@/lib/entreprise/superutilisateur': { exigerSuperutilisateur: async () => ({ user: { id: 'u' }, response: null }) }, '@/lib/rate-limit': { checkRateLimit: async () => true },
    '@/lib/entreprise/depart': { viderFichiersDetruits: async () => { actions.push('fichiers'); return 0; } }, '@/lib/email/depart': { envoyerSuppressionFaite: async (a) => { actions.push(a.join()); } },
  });
  const demande = (corps) => new Request('https://app.test', { method: 'POST', body: JSON.stringify(corps) });
  for (const [refus, statut] of [['DESTRUCTION_PREMATUREE', 409], ['DEPART_INTERDIT', 409], ['NOM_DIFFERENT', 400], ['Accès refusé', 403], ['autre', 500]]) {
    const actions = [], erreur = console.error; console.error = () => {};
    assert.equal((await route(refus, actions).POST(demande({ entrepriseId: E1, nom: 'Alpha' }))).status, statut); console.error = erreur;
    assert.deepEqual(actions, ['plateforme_confirmer_destruction']);
  }
  for (const corps of [{}, { entrepriseId: 'x', nom: 'A' }, { entrepriseId: E1 }]) { const a = []; assert.equal((await route(null, a).POST(demande(corps))).status, 400); assert.deepEqual(a, []); }
  const actions = []; assert.equal((await route(null, actions).POST(demande({ entrepriseId: E1, nom: 'Alpha' }))).status, 200);
  assert.deepEqual(actions, ['plateforme_confirmer_destruction', 'detruire_entreprise', 'fichiers', 'a@alpha.test']);
});

test('La destruction n’a qu’un seul appelant, jamais la tâche quotidienne', () => {
  const trouves = [];
  (function parcourir(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const c = path.join(d, e.name); if (e.isDirectory()) parcourir(c); else if (/\.tsx?$/.test(e.name) && fs.readFileSync(c, 'utf8').includes('detruire_entreprise')) trouves.push(path.relative(path.join(__dirname, '..'), c)); } })(path.join(__dirname, '../src'));
  assert.deepEqual(trouves, ['src/app/api/plateforme/destruction/route.ts']);
});

test('Lecture seule : écritures de l’API refusées avant tout effet, lectures et départ permis', async () => {
  const { NextRequest } = require('next/server');
  const appeler = async (methode, chemin, etat) => {
    const { updateSession } = load('src/lib/supabase/middleware.ts', { '@/lib/env': { getSupabaseUrl: () => 'x', getSupabaseAnonKey: () => 'x' },
      '@supabase/ssr': { createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) }, rpc: async (n) => { assert.equal(n, 'etat_depart'); return etat; } }) } });
    return (await updateSession(new NextRequest(`https://app.test${chemin}`, { method: methode }))).status;
  };
  const depart = { data: { destruction_le: 'x' }, error: null };
  for (const [m, c] of [['POST', '/api/assistant/legal'], ['DELETE', '/api/visites/x'], ['PATCH', '/api/ecarts/x/statut'], ['POST', '/api/entreprise/autre']]) {
    assert.equal(await appeler(m, c, depart), 403, c); assert.equal(await appeler(m, c, { data: null, error: null }), 200); assert.equal(await appeler(m, c, { data: null, error: { message: 'panne' } }), 200);
  }
  for (const [m, c] of [['GET', '/api/entreprise/export'], ['DELETE', '/api/entreprise/depart'], ['PATCH', '/api/plateforme/entreprise'], ['GET', '/dashboard']]) assert.equal(await appeler(m, c, depart), 200, c);
});
