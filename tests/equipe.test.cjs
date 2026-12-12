const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-ts.cjs');
const { requireApiUser } = load('src/lib/supabase/require-api-user.ts');
const admin = 'aaaaaaaa-1111-4111-8111-111111111111';
const cible = 'bbbbbbbb-2222-4222-8222-222222222222';

function preparer({ role = 'administrateur', entreprise = 'A', entrepriseCible = 'A', erreurProfil = null, lignes = [{ id: cible }], erreurAuth = null } = {}) {
  const actions = [];
  const client = { from: () => { const q = { select: () => q, eq: () => q, single: async () => ({ data: { role, entreprise_id: entreprise } }) }; return q; } };
  const service = {
    from: () => {
      let ecriture = null;
      const q = {
        select: () => ecriture ? Promise.resolve({ data: erreurProfil ? null : lignes, error: erreurProfil }) : q,
        update: v => { ecriture = v; actions.push(['profil', v.desactive_le === null ? 'actif' : 'désactivé']); return q; },
        eq: () => q, maybeSingle: async () => ({ data: { nom: 'Contrôleur', entreprise_id: entrepriseCible } }),
      };
      return q;
    },
    auth: { admin: { updateUserById: async (_id, v) => { actions.push(['auth', v.ban_duration]); return { error: erreurAuth }; } } },
  };
  const route = load('src/app/api/admin/activation-compte/route.ts', {
    '@/lib/supabase/server': { createClient: async () => client, createServiceClient: async () => service },
    '@/lib/supabase/require-api-user': { requireApiUser: async () => ({ user: { id: admin }, response: null }) },
    '@/lib/rate-limit': { checkRateLimit: async () => true },
    '@/lib/audit': { journaliser: async e => { actions.push(['journal', e.action]); return true; } },
  });
  const appeler = corps => route.PATCH(new Request('https://app.test/api', { method: 'PATCH', body: JSON.stringify(corps) }));
  return { actions, appeler };
}

test('Activation : refus sans écriture', async () => {
  for (const [options, corps, statut] of [
    [{ role: 'inspecteur' }, { userId: cible, actif: false }, 403],
    [{ entreprise: null, entrepriseCible: null }, { userId: cible, actif: false }, 403],
    [{}, { userId: admin, actif: false }, 400],
    [{}, { userId: 'x', actif: false }, 400],
    [{}, { userId: cible, actif: 'false' }, 400],
    [{ entrepriseCible: 'B' }, { userId: cible, actif: false }, 404],
    [{ entrepriseCible: null }, { userId: cible, actif: false }, 404],
  ]) {
    const { actions, appeler } = preparer(options);
    assert.equal((await appeler(corps)).status, statut, JSON.stringify([options, corps]));
    assert.deepEqual(actions, []);
  }
});

test('Activation : la base ferme avant la connexion, et rouvre après', async () => {
  let p = preparer();
  assert.equal((await p.appeler({ userId: cible, actif: false })).status, 200);
  assert.deepEqual(p.actions, [['profil', 'désactivé'], ['auth', '876000h'], ['journal', 'deactivate_user']]);
  p = preparer();
  assert.equal((await p.appeler({ userId: cible, actif: true })).status, 200);
  assert.deepEqual(p.actions, [['auth', 'none'], ['profil', 'actif'], ['journal', 'reactivate_user']]);
});

test('Activation : échecs annoncés', async () => {
  let p = preparer({ erreurProfil: { message: 'DERNIER_ADMINISTRATEUR' } });
  assert.equal((await p.appeler({ userId: cible, actif: false })).status, 409);
  p = preparer({ lignes: [] });
  assert.equal((await p.appeler({ userId: cible, actif: false })).status, 500);
  p = preparer({ erreurAuth: { message: 'panne' } });
  const reponse = await p.appeler({ userId: cible, actif: false });
  assert.equal(reponse.status, 200);
  assert.match((await reponse.json()).avertissement, /connexion/);
  p = preparer({ erreurAuth: { message: 'panne' } });
  assert.equal((await p.appeler({ userId: cible, actif: true })).status, 502);
  assert.deepEqual(p.actions, [['auth', 'none']]);
});

test('API : un compte désactivé reçoit un motif distinct du second facteur', async () => {
  const client = { auth: { getUser: async () => ({ data: { user: { id: cible } }, error: null }) }, rpc: async nom => ({ data: nom === 'compte_desactive', error: null }) };
  const { response } = await requireApiUser(client);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'COMPTE_DESACTIVE');
});
