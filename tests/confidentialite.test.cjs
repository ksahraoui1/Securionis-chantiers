const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { renderToStaticMarkup } = require('react-dom/server');
const React = require('react');
const load = require('./load-ts.cjs');

const { lireDeclaration, normaliserDeclaration, verifierDeclaration } = load('src/lib/confidentialite.ts');
const REMPLISSAGE = `${'Nous protégeons vos données. '.repeat(25)}\n`;
const PRET = `# Déclaration de confidentialité

Dec 12, 2026 · @Une Personne

## 1. Qui est responsable

**Nous** : Exemple SA, Lausanne. Contact : [privacy@example.test](mailto:privacy@example.test).

${REMPLISSAGE}
## 2. Données

| Données | Durée |
| --- | --- |
| **Compte** : nom | Jusqu'au départ |
| [Loi](https://www.fedlex.admin.ch/eli/cc/2022/491/fr) \\| note | 90 jours |

- savoir ;
- **corriger** une donnée.
`;
const rendu = (texte) => renderToStaticMarkup(React.createElement(load('src/components/confidentialite/texte-declaration.tsx').TexteDeclaration, { texte }));

test('Déclaration : export du document lu en titres, listes et tableaux', () => {
  assert.deepEqual(verifierDeclaration(PRET), []);
  assert.deepEqual(lireDeclaration(PRET).map((b) => b.type), ['titre', 'titre', 'paragraphe', 'paragraphe', 'titre', 'tableau', 'liste']);
  assert(!normaliserDeclaration(PRET).includes('Une Personne'), 'la ligne d’auteur de l’export n’est pas publiée');
  const tableau = lireDeclaration(PRET).find((b) => b.type === 'tableau');
  assert.deepEqual(tableau.lignes[1][0].map((m) => m.texte), ['Loi', ' | note']);
  const html = rendu(PRET);
  assert(html.includes('<strong') && html.includes('href="mailto:privacy@example.test"') && html.includes('<li>savoir ;</li>') && !html.includes('**'));
  assert.deepEqual(verifierDeclaration(`﻿${PRET.replaceAll('\n', '\r\n')}`), [], 'fichier enregistré sous Windows');
});

test('Déclaration : un texte incomplet ne se publie pas', () => {
  const refuse = (texte, motif) => assert(verifierDeclaration(texte).some((e) => motif.test(e)), `${motif} : ${verifierDeclaration(texte)}`);
  refuse(PRET.replace('Exemple SA', '\\[raison sociale\\]'), /\[raison sociale\]/);
  refuse(PRET.replace('90 jours', '\\[90 jours\\]'), /\[90 jours\]/);
  refuse(PRET.replace('une donnée', '**\\[durée\\]**'), /\[durée\]/);
  refuse(PRET.replace('## 1.', '## À compléter avant publication\n\n- [ ] Identité\n\n## 1.'), /encore présente/);
  refuse(PRET.replace('## 1.', '## À compléter avant publication\n\nRien.\n\n## 1.'), /encore présente/);
  refuse(PRET.replace('# Déclaration de confidentialité', ''), /titre/);
  refuse(PRET.replace('https://www', 'http://www'), /Lien refusé/);
  refuse(PRET.replace('https://www.fedlex.admin.ch/eli/cc/2022/491/fr', 'javascript:alert`1`'), /Lien refusé/);
  refuse(PRET.replace('- savoir', '1. savoir'), /non prise en charge/);
  refuse(`${PRET}\n![image](https://example.test/x.png)\n`, /non prise en charge/);
  refuse(PRET.replace(' | 90 jours |', ' |'), /incomplète/);
  refuse('# Court', /trop court/);
  refuse(PRET + 'x'.repeat(60_000), /trop long/);
});

test('Déclaration : aucun HTML du texte n’est interprété', () => {
  const html = rendu(`${PRET}\nTexte <script>alert(1)</script> & <img src=x onerror=alert(1)>\n`);
  assert(!/<script|<img/.test(html) && html.includes('&lt;script&gt;'));
  assert.equal(lireDeclaration('** \\ [ ](x) **seul | \\').length, 1, 'un texte mal formé se lit sans erreur');
});

test('Déclaration : route réservée, texte revérifié, version publiée sans ligne d’auteur', async () => {
  const appels = [];
  const route = (reponse) => load(path.resolve(__dirname, '../src/app/api/plateforme/declaration/route.ts'), {
    '@/lib/supabase/server': { createClient: async () => ({ rpc: async (nom, args) => { appels.push([nom, args]); return reponse; } }) },
    '@/lib/entreprise/superutilisateur': { exigerSuperutilisateur: async () => ({ user: { id: 'u' } }) },
    '@/lib/rate-limit': { checkRateLimit: async () => true },
    '@/lib/entreprise/inscription': { TROP: () => new Response(null, { status: 429 }) },
  });
  const poster = (corps, reponse = { data: 1, error: null }) => route(reponse).POST(new Request('https://app.test/x', { method: 'POST', body: corps }));
  for (const corps of ['', '{}', '{"texte":3}', JSON.stringify({ texte: PRET.replace('Exemple SA', '\\[nom\\]') })]) assert.equal((await poster(corps)).status, 400);
  assert.equal(appels.length, 0, 'rien n’atteint la base');
  const ok = await poster(JSON.stringify({ texte: PRET }));
  assert.deepEqual([ok.status, await ok.json()], [200, { version: 1 }]);
  assert.equal(appels[0][0], 'plateforme_publier_declaration');
  assert(!appels[0][1].p_texte.includes('@Une Personne'));
  const erreur = console.error; console.error = () => {};
  try { assert.equal((await poster(JSON.stringify({ texte: PRET }), { data: null, error: { message: 'panne' } })).status, 500); } finally { console.error = erreur; }
});

test('Passage quotidien : effacement en dernier, échec signalé sans bloquer les avis', async () => {
  const ordre = [];
  const lancer = async (purge) => load('src/app/api/plateforme/tache-departs/route.ts', {
    '@/lib/machine': { refuserSiPasMachine: () => null },
    '@/lib/entreprise/depart': { notifierDeparts: async () => { ordre.push('avis'); return { envoyes: 0, erreurs: 0 }; }, viderFichiersDetruits: async () => { ordre.push('fichiers'); return 0; } },
    '@/lib/supabase/server': { createServiceClient: async () => ({ rpc: async (nom) => { ordre.push(nom); if (purge instanceof Error) throw purge; return purge; } }) },
  }).POST(new Request('http://127.0.0.1/x', { method: 'POST' }));
  const ok = await lancer({ data: { connexions: 2 }, error: null });
  assert.deepEqual([ok.status, (await ok.json()).effaces, ordre], [200, { connexions: 2 }, ['avis', 'fichiers', 'purger_donnees_expirees']]);
  const erreur = console.error; console.error = () => {};
  try { for (const panne of [{ data: null, error: { message: 'x' } }, new Error('réseau')]) assert.equal((await lancer(panne)).status, 500); } finally { console.error = erreur; }
});
