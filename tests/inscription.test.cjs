const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-ts.cjs');
const nouveau = 'aaaaaaaa-1111-4111-8111-111111111111';
const inacheve = 'bbbbbbbb-2222-4222-8222-222222222222';
const JETON = 'A'.repeat(43);
const CONTRAT = 'c'.repeat(64);
const contrat = { version: 2, empreinte: CONTRAT };

function preparer({ ouvert = true, quota = () => true, resultat = 'creee', demande = { entreprise: 'E', nom: 'N', email: 'n@e.ch', ouverte: true, compte: null, contrat }, erreurFinale = null, erreurEmail = null, restants = 0 } = {}) {
  const actions = [], quotas = [], apres = [], copies = [];
  const service = {
    rpc: async (nom, p) => {
      if (nom === 'inscriptions_ouvertes') return { data: ouvert, error: null };
      actions.push([nom, p]);
      if (nom === 'preparer_inscription_entreprise') return { data: resultat, error: null };
      if (nom === 'lire_inscription_entreprise') return { data: demande, error: null };
      return { data: erreurFinale ? null : 'E1', error: erreurFinale };
    },
    auth: { admin: {
      createUser: async v => { actions.push(['createUser', v]); return { data: { user: { id: nouveau } }, error: null }; },
      updateUserById: async (id, v) => { actions.push(['updateUser', id, Object.keys(v)]); return { error: null }; },
      deleteUser: async () => { actions.push(['deleteUser']); },
    } },
  };
  const serveur = { '@/lib/supabase/server': { createServiceClient: async () => service, createClient: async () => { throw Error('session inutile'); } } };
  const commun = { ...serveur,
    'next/server': { ...require('next/server'), after: f => apres.push(f) },
    '@/lib/entreprise/documents-depart': { copierDocumentsDepart: async e => { copies.push(e); return restants; } },
    '@/lib/rate-limit': { checkRateLimit: async (cle, n) => { quotas.push(cle); return quota(cle, n); } },
    '@/lib/entreprise/inscription': load('src/lib/entreprise/inscription.ts', serveur),
    '@/lib/email/inscription': {
      envoyerConfirmationInscription: async (to, jeton) => { if (erreurEmail) throw erreurEmail; actions.push(['confirmation', to, jeton]); },
      envoyerCompteExistant: async to => { actions.push(['existant', to]); },
    } };
  const appeler = (route, corps) => load(`src/app/api/inscription/${route}route.ts`, commun).POST(new Request('https://app.test/api', {
    method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) }));
  return { actions, quotas, apres, copies, appeler };
}
const saisie = { entreprise: ' Alpha  SA ', nom: 'Zoé', email: ' Zoe@Alpha.CH ' };

test('Inscription : même réponse que le compte existe ou non, jeton jamais stocké en clair', async () => {
  const a = preparer(); const b = preparer({ resultat: 'compte_existant' });
  const ra = await a.appeler('', saisie), rb = await b.appeler('', saisie);
  assert.deepEqual([ra.status, await ra.json()], [rb.status, await rb.json()]);
  const demande = a.actions[0][1], envoi = a.actions[1];
  assert.equal(demande.p_entreprise, 'Alpha SA'); assert.equal(demande.p_email, 'zoe@alpha.ch');
  assert.match(demande.p_jeton_hash, /^[0-9a-f]{64}$/); assert.match(envoi[2], /^[\w-]{43}$/); assert.notEqual(demande.p_jeton_hash, envoi[2]);
  assert.deepEqual(b.actions[1], ['existant', 'zoe@alpha.ch']);
  assert(!a.quotas.join().includes('203.0.113.9') && !a.quotas.join().includes('zoe@'), 'ni IP ni email en clair dans les quotas');
});

test('Inscription : refus sans aucune écriture', async () => {
  for (const [options, corps, statut] of [
    [{ ouvert: false }, saisie, 403],
    [{ quota: c => !c.startsWith('inscription-ip') }, saisie, 429],
    [{ quota: c => !c.startsWith('inscription-email') }, saisie, 429],
    [{ quota: c => c !== 'inscription-total' }, saisie, 429],
    [{}, { ...saisie, email: 'a@b.ch\r\nBcc: x@y.ch' }, 400],
    [{}, { ...saisie, entreprise: '<b>X</b>' }, 400],
    [{}, { ...saisie, nom: 'A\nB' }, 400],
    [{}, { ...saisie, entreprise: 'x'.repeat(121) }, 400],
    [{}, '[]', 400], [{}, '{', 400], [{}, JSON.stringify({ ...saisie, z: 'z'.repeat(5000) }), 400],
  ]) {
    const p = preparer(options);
    assert.equal((await p.appeler('', corps)).status, statut, JSON.stringify(corps).slice(0, 80));
    assert.deepEqual(p.actions, []);
  }
  assert.equal((await preparer({ erreurEmail: Error('refus') }).appeler('', saisie)).status, 502);
});

test('Confirmation : compte puis entreprise, marqueur serveur, reprise sans doublon', async () => {
  let p = preparer();
  assert.equal((await p.appeler('confirmer/', { jeton: JETON, motDePasse: 'Solide123', contrat: CONTRAT })).status, 200);
  assert.deepEqual(p.actions.map(a => a[0]), ['lire_inscription_entreprise', 'createUser', 'finaliser_inscription_entreprise']);
  assert.deepEqual(p.actions[1][1].app_metadata, { cree_par: 'inscription' });
  assert.equal(p.actions[1][1].email, 'n@e.ch'); assert.equal(p.actions[2][1].p_utilisateur, nouveau); assert.equal(p.actions[2][1].p_contrat, CONTRAT);
  assert.deepEqual(p.copies, [], 'les documents ne retardent pas la réponse');
  await p.apres[0](); assert.deepEqual(p.copies, ['E1']);
  p = preparer({ restants: 2 }); await p.appeler('confirmer/', { jeton: JETON, motDePasse: 'Solide123', contrat: CONTRAT });
  await p.apres[0](); assert.deepEqual(p.copies, ['E1', 'E1'], 'un second passage, pas davantage');
  p = preparer({ demande: { entreprise: 'E', nom: 'N', email: 'n@e.ch', ouverte: true, compte: inacheve, contrat } });
  assert.equal((await p.appeler('confirmer/', { jeton: JETON, motDePasse: 'Solide123', contrat: CONTRAT })).status, 200);
  assert.deepEqual(p.actions.map(a => a[0]), ['lire_inscription_entreprise', 'updateUser', 'finaliser_inscription_entreprise']);
  assert.equal(p.actions[2][1].p_utilisateur, inacheve);
});

test('Confirmation : refus et pannes', async () => {
  for (const [options, corps, statut] of [
    [{}, { jeton: 'court', motDePasse: 'Solide123', contrat: CONTRAT }, 410],
    [{}, { jeton: JETON, motDePasse: 'faible' }, 400],
    [{}, { jeton: JETON, motDePasse: 'Aa1' + 'x'.repeat(80) }, 400],
    [{ demande: null }, { jeton: JETON, motDePasse: 'Solide123', contrat: CONTRAT }, 410],
    [{ demande: { ouverte: false, contrat } }, { jeton: JETON, motDePasse: 'Solide123', contrat: CONTRAT }, 403],
  ]) {
    const p = preparer(options);
    assert.equal((await p.appeler('confirmer/', corps)).status, statut);
    assert(!p.actions.some(a => a[0] !== 'lire_inscription_entreprise'));
  }
  for (const [message, statut] of [['INSCRIPTIONS_FERMEES', 403], ['CONTRAT_DIFFERENT', 409], ['INSCRIPTION_INVALIDE', 410], ['délai dépassé', 503]]) {
    const p = preparer({ erreurFinale: { message } });
    assert.equal((await p.appeler('confirmer/', { jeton: JETON, motDePasse: 'Solide123', contrat: CONTRAT })).status, statut);
    assert(!p.actions.some(a => a[0] === 'deleteUser'), 'un compte peut-être rattaché n’est jamais supprimé');
    assert.deepEqual(p.apres, [], 'aucune copie sans entreprise');
  }
});

test('Emails d’inscription : aucun texte saisi, jeton dans le fragment', async () => {
  const messages = [];
  const email = load('src/lib/email/inscription.ts', {
    resend: { Resend: class { emails = { send: async m => { messages.push(m); return { error: null }; } }; } },
    '@/lib/env': { getAppUrl: () => 'https://app.test', getResendApiKey: () => 'x', getResendFromEmail: () => 'no@app.test' },
  });
  await email.envoyerConfirmationInscription('z@a.ch', JETON);
  assert(messages[0].html.includes(`https://app.test/inscription/confirmer#jeton=${JETON}`));
  assert.deepEqual(messages[0].to, ['z@a.ch']);
});

test('Plateforme : superutilisateur exigé, entrées bornées', async () => {
  const id = nouveau, appels = [];
  const charger = (route, autorise, erreur = null) => load(`src/app/api/plateforme/${route}/route.ts`, {
    '@/lib/supabase/server': { createClient: async () => ({}), createServiceClient: async () => ({ rpc: async (n, p) => { appels.push([n, p]); return { error: erreur }; } }) },
    '@/lib/rate-limit': { checkRateLimit: async () => true },
    '@/lib/entreprise/superutilisateur': { ...load('src/lib/entreprise/superutilisateur.ts'), exigerSuperutilisateur: async () => autorise ? { user: { id }, response: null } : { user: null, response: new Response(null, { status: 403 }) } },
  });
  const patch = (route, corps, autorise = true, erreur) => charger(route, autorise, erreur).PATCH(new Request('https://app.test', { method: 'PATCH', body: JSON.stringify(corps) }));
  const e = { entrepriseId: inacheve, suspendue: true, maxComptes: 5, maxEmailsJour: null, maxIaMois: 50 };
  assert.equal((await patch('entreprise', e, false)).status, 403);
  assert.equal((await patch('reglages', { ouvertes: true, maxEntreprises: 3 }, false)).status, 403);
  for (const mauvais of [{ maxComptes: 0 }, { maxComptes: '5' }, { maxComptes: undefined }, { maxEmailsJour: 1.5 }, { maxIaMois: 0 }, { maxIaMois: undefined }, { suspendue: 'oui' }, { entrepriseId: 'x' }]) assert.equal((await patch('entreprise', { ...e, ...mauvais })).status, 400);
  assert.equal((await patch('reglages', { ouvertes: true, maxEntreprises: -1 })).status, 400);
  assert.deepEqual(appels, []);
  assert.equal((await patch('entreprise', e)).status, 200);
  assert.equal(appels[0][1].p_acteur, id);
  assert.equal(appels[0][1].p_max_ia, 50);
  assert.equal((await patch('entreprise', e, true, { message: 'ENTREPRISE_PROTEGEE' })).status, 409);
});

test('Superutilisateur : décidé par la base, panne fermée', async () => {
  for (const [reponse, statut] of [[{ data: true }, null], [{ data: false }, 403], [{ data: null }, 403], [{ data: null, error: { message: 'x' } }, 503]]) {
    const { exigerSuperutilisateur } = load('src/lib/entreprise/superutilisateur.ts', { '@/lib/supabase/require-api-user': { requireApiUser: async () => ({ user: { id: nouveau }, response: null }) } });
    const r = await exigerSuperutilisateur({ rpc: async () => ({ error: null, ...reponse }) });
    assert.equal(r.response?.status ?? null, statut);
  }
});

test('Documents de départ : copie complète, reprise, panne isolée', async () => {
  const file = Array.from({ length: 15 }, (_, i) => ({ source_id: `s${i}`, source: `a/${i}`, cible: `b/${i}` }));
  const charger = ({ lecture = null, copieRefusee = [], inscriptionRefusee = [] } = {}) => {
    const copies = [], inscrits = []; let enCours = 0, pic = 0;
    const service = {
      rpc: async (nom, p) => {
        if (nom === 'documents_depart_manquants') return lecture ? { data: null, error: lecture } : { data: file, error: null };
        if (inscriptionRefusee.includes(p.p_source)) return { error: { message: 'FICHIER_ABSENT' } };
        inscrits.push(p.p_source); return { error: null };
      },
      storage: { from: bucket => ({ copy: async (de, vers) => {
        assert.equal(bucket, 'rapports'); pic = Math.max(pic, ++enCours); await new Promise(r => setImmediate(r)); enCours--;
        if (de === 'a/14') throw Error('coupure'); copies.push([de, vers]);
        return { error: copieRefusee.includes(de) ? { message: 'existe déjà' } : null };
      } }) },
    };
    return { copies, inscrits, pic: () => pic, ...load('src/lib/entreprise/documents-depart.ts', { '@/lib/supabase/server': { createServiceClient: async () => service } }) };
  };
  const journal = console.error; console.error = () => {};
  try {
    // s14 : coupure ; s3 : fichier absent ; s5 : déjà copié lors d'un essai précédent.
    const c = charger({ copieRefusee: ['a/5', 'a/3'], inscriptionRefusee: ['s3'] });
    assert.equal(await c.copierDocumentsDepart('E1'), 2);
    assert.equal(c.inscrits.length, 13); assert(c.inscrits.includes('s5') && !c.inscrits.includes('s3'));
    assert(c.pic() <= 6); assert.deepEqual(c.copies.find(x => x[0] === 'a/0'), ['a/0', 'b/0']);
    assert.equal(await charger({ lecture: { message: 'x' } }).copierDocumentsDepart('E1'), null);
  } finally { console.error = journal; }
});

test('Plateforme : reprise de la copie réservée au superutilisateur', async () => {
  const demandes = [];
  const poster = (autorise, corps, reste) => load('src/app/api/plateforme/documents/route.ts', {
    '@/lib/supabase/server': { createClient: async () => ({}) }, '@/lib/rate-limit': { checkRateLimit: async () => true },
    '@/lib/entreprise/superutilisateur': { exigerSuperutilisateur: async () => autorise ? { user: { id: nouveau }, response: null } : { user: null, response: new Response(null, { status: 403 }) } },
    '@/lib/entreprise/documents-depart': { copierDocumentsDepart: async e => { demandes.push(e); return reste; } },
  }).POST(new Request('https://app.test', { method: 'POST', body: JSON.stringify(corps) }));
  assert.equal((await poster(false, { entrepriseId: inacheve }, 0)).status, 403);
  assert.equal((await poster(true, { entrepriseId: 'x' }, 0)).status, 400);
  assert.deepEqual(demandes, []);
  for (const [reste, statut] of [[0, 200], [3, 502], [null, 503]]) assert.equal((await poster(true, { entrepriseId: inacheve }, reste)).status, statut);
});

test('Contrat : aucun compte créé sans acceptation de la version en vigueur', async () => {
  for (const [accepte, statut] of [[undefined, 400], [true, 400], ['C'.repeat(64), 400], ['d'.repeat(64), 409]]) {
    const p = preparer();
    const r = await p.appeler('confirmer/', { jeton: JETON, motDePasse: 'Solide123', contrat: accepte });
    assert.equal(r.status, statut); assert.match((await r.json()).error, /contrat/);
    assert(!p.actions.some(a => a[0] !== 'lire_inscription_entreprise'));
  }
  const sans = preparer({ demande: { entreprise: 'E', nom: 'N', email: 'n@e.ch', ouverte: true, compte: null, contrat: null } });
  assert.equal((await sans.appeler('confirmer/', { jeton: JETON, motDePasse: 'Solide123', contrat: CONTRAT })).status, 409);
  const vu = await preparer().appeler('verifier/', { jeton: JETON });
  assert.deepEqual((await vu.json()).contrat, contrat, 'la page reçoit la version à accepter');
});

test('Contrat : lecture par empreinte seulement, octets exacts', async () => {
  const appels = [], pdf = Buffer.from('%PDF-1.7 é\0\xff', 'latin1');
  const lire = (requete, reponse = { data: { version: 2, fichier: pdf.toString('base64') }, error: null }, quota = true) => load('src/app/api/inscription/contrat/route.ts', {
    '@/lib/supabase/server': { createServiceClient: async () => ({ rpc: async (n, p) => { appels.push([n, p]); return reponse; } }) },
    '@/lib/rate-limit': { checkRateLimit: async () => quota },
    '@/lib/entreprise/inscription': load('src/lib/entreprise/inscription.ts', { '@/lib/supabase/server': {} }),
  }).GET(new Request(`https://app.test/api/inscription/contrat${requete}`));
  for (const mauvais of ['', '?empreinte=1', `?empreinte=${CONTRAT}'`, `?empreinte=${'C'.repeat(64)}`]) assert.equal((await lire(mauvais)).status, 404);
  assert.equal((await lire(`?empreinte=${CONTRAT}`, undefined, false)).status, 429);
  assert.deepEqual(appels, []);
  const r = await lire(`?empreinte=${CONTRAT}`);
  assert.equal(r.headers.get('content-type'), 'application/pdf'); assert.match(r.headers.get('content-disposition'), /^inline; filename="[\w-]+v2\.pdf"$/);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), pdf);
  assert.equal((await lire(`?empreinte=${CONTRAT}`, { data: null, error: null })).status, 404);
  const journal = console.error; console.error = () => {};
  try { assert.equal((await lire(`?empreinte=${CONTRAT}`, { data: null, error: { message: 'x' } })).status, 503); } finally { console.error = journal; }
});

test('Contrat : publication réservée au superutilisateur, PDF contrôlé', async () => {
  const appels = []; let autorise = true, erreur = null;
  const publier = (contenu, entetes) => {
    const corps = new FormData(); if (contenu) corps.set('fichier', new File([contenu], 'contrat.pdf'));
    return load('src/app/api/plateforme/contrat/route.ts', {
      '@/lib/supabase/server': { createClient: async () => ({ rpc: async (n, p) => { appels.push([n, p]); return { data: 1, error: erreur }; } }) },
      '@/lib/rate-limit': { checkRateLimit: async () => true },
      '@/lib/entreprise/contrat': load('src/lib/entreprise/contrat.ts'),
      '@/lib/entreprise/inscription': load('src/lib/entreprise/inscription.ts', { '@/lib/supabase/server': {} }),
      '@/lib/entreprise/superutilisateur': { exigerSuperutilisateur: async () => autorise ? { user: { id: nouveau }, response: null } : { user: null, response: new Response(null, { status: 403 }) } },
    }).POST(new Request('https://app.test', { method: 'POST', body: corps, headers: entetes }));
  };
  const pdf = '%PDF-1.7' + 'x'.repeat(200);
  autorise = false; assert.equal((await publier(pdf)).status, 403); autorise = true;
  for (const [contenu, statut] of [[null, 400], ['%PDF-', 400], ['<html>' + 'x'.repeat(200), 400], ['%PDF-' + 'x'.repeat(3 * 1024 * 1024), 413]]) assert.equal((await publier(contenu)).status, statut);
  assert.equal((await publier(pdf, { 'content-length': '9000000' })).status, 413);
  assert.deepEqual(appels, []);
  assert.equal((await publier(pdf)).status, 200);
  assert.deepEqual(appels, [['plateforme_publier_contrat', { p_fichier: Buffer.from(pdf).toString('base64') }]]);
  const journal = console.error; console.error = () => {};
  try { for (const [message, statut] of [['CONTRAT_DEJA_PUBLIE', 409], ['panne', 500]]) { erreur = { message }; assert.equal((await publier(pdf)).status, statut); } } finally { console.error = journal; }
});

test('Polices : aucune ressource chargée chez un tiers, police d’icônes hors du middleware', () => {
  const fs = require('node:fs'), path = require('node:path');
  const lister = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? lister(path.join(d, e.name)) : [path.join(d, e.name)]);
  const fautifs = lister('src').filter(f => /\.(tsx?|css)$/.test(f) && /googleapis|gstatic/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(fautifs, []);
  const motif = new RegExp(`^${JSON.parse(fs.readFileSync('src/middleware.ts', 'utf8').match(/^\s+("\/\(\(.*"),$/m)[1])}$`);
  assert(!motif.test('/fonts/material-symbols-outlined.woff2')); assert(motif.test('/dashboard')); assert(motif.test('/api/inscription/contrat'));
});
