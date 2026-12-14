const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-ts.cjs');

test('Emails : réponse vers le contact de l’entreprise, jamais vers une adresse en dur', () => {
  const { avertissementReponse } = load('src/lib/email/avertissement.ts');
  assert(avertissementReponse(' contact@alpha.test ').includes('Pour nous écrire : contact@alpha.test'));
  for (const vide of [null, undefined, '', 'pas une adresse', '<b>a@b.test</b>', 'a@b.test"><script>']) {
    const html = avertissementReponse(vide);
    assert(html.includes('Merci de ne pas répondre à cet email.') && !html.includes('Pour nous écrire') && !html.includes('script'));
  }
});

test('Rapport de visite : le contact suit l’entreprise de l’inspecteur', async () => {
  const messages = [];
  const { sendRapport } = load('src/lib/email/send-rapport.ts', {
    resend: { Resend: class { emails = { send: async (m) => { messages.push(m); return { data: {}, error: null }; } }; } },
    '@/lib/env': { getResendApiKey: () => 'x', getResendFromEmail: () => 'no@app.test' },
  });
  for (const email of ['a@alpha.test', 'b@beta.test']) await sendRapport(Buffer.from('x'), [{ nom: 'C', email: 'client@exemple.test' }], 'Rue 1', '2026-12-01', 'Insp', { nom: 'E', email });
  assert(messages[0].html.includes('Pour nous écrire : a@alpha.test') && !messages[0].html.includes('beta'));
  assert(messages[1].html.includes('Pour nous écrire : b@beta.test') && !messages[1].html.includes('alpha'));
  for (const route of ['documents/email', 'comparaisons/[id]/email', 'comparaisons/[id]/rapport-auto']) assert(fs.readFileSync(path.join(__dirname, `../src/app/api/${route}/route.ts`), 'utf8').includes('${avertissementReponse('));
});

// BTP-UP est la marque de la plateforme (décision du 14 décembre 2026) : elle
// ne s'écrit qu'une fois, dans src/lib/marque.ts. Aucune adresse personnelle ni
// marque d'entreprise cliente ailleurs dans le code.
test('Aucune adresse personnelle, marque de plateforme écrite une seule fois', () => {
  const fautifs = [];
  const marque = path.join(__dirname, '../src/lib/marque.ts');
  (function parcourir(dossier) {
    for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
      const chemin = path.join(dossier, e.name);
      if (e.isDirectory()) parcourir(chemin);
      else if (/\.tsx?$/.test(e.name)) {
        const source = fs.readFileSync(chemin, 'utf8');
        if (/@gmail\.com/i.test(source) || (chemin !== marque && /BTP-?UP/i.test(source))) fautifs.push(chemin);
      }
    }
  })(path.join(__dirname, '../src'));
  assert.deepEqual(fautifs, []);
  assert.match(fs.readFileSync(marque, 'utf8'), /NOM_MARQUE = "BTP-UP"/);
});

test('Plafond de l’IA : aucun appel payant sans accord de la base', async () => {
  const cas = [[{ data: true }, null], [{ data: false }, 429], [{ data: null }, 429], [{ data: true, error: { message: 'panne' } }, 503]];
  for (const [resultat, statut] of cas) {
    const { refuserSiQuotaIa } = load('src/lib/entreprise/quota-ia.ts', { '@/lib/supabase/server': { createServiceClient: async () => ({ rpc: async () => resultat }) } });
    const reponse = await refuserSiQuotaIa('u');
    assert.equal(reponse?.status ?? null, statut);
  }
  for (const route of ['assistant/legal', 'photos/analyze']) {
    const source = fs.readFileSync(path.join(__dirname, `../src/app/api/${route}/route.ts`), 'utf8');
    assert(source.indexOf('refuserSiQuotaIa(user.id)') > 0 && source.indexOf('refuserSiQuotaIa(user.id)') < source.indexOf('messages.create('));
  }
});

test('Facturation : réservée, panne fermée', async () => {
  const charger = async (rpc) => {
    const { exigerAdministrateur } = load('src/lib/facturation/acces.ts', { '@/lib/supabase/require-api-user': { requireApiUser: async () => ({ user: { id: 'u' }, response: null }) } });
    const requete = { select: () => requete, eq: () => requete, maybeSingle: async () => ({ data: { role: 'administrateur', entreprise_id: 'e' } }) };
    return exigerAdministrateur({ from: () => requete, rpc: async () => rpc });
  };
  assert.equal((await charger({ data: true })).entrepriseId, 'e');
  for (const refus of [{ data: false }, { data: null, error: { message: 'panne' } }]) assert.equal((await charger(refus)).response.status, 403);
});
