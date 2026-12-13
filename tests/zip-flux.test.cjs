const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const load = require('./load-ts.cjs');

const { zipEnFlux, segmentSur } = load('src/lib/utils/zip-flux.ts');

test('les premiers octets partent avant un contenu lent', async () => {
  let libere;
  const lent = new Promise((r) => { libere = r; });
  const flux = zipEnFlux([
    { nom: 'a/premiere.jpg', contenu: async () => { await lent; return Buffer.from('photo-1'); } },
    { nom: 'a/absente.jpg', contenu: async () => null },
    { nom: 'b/seconde.jpg', contenu: async () => Buffer.from('photo-2') },
  ], { nom: 'MANIFESTE.txt', contenu: async () => 'fin' });
  const lecteur = flux.getReader();
  const premier = await Promise.race([lecteur.read(), new Promise((r) => setTimeout(() => r('attente'), 1000))]);
  assert.notEqual(premier, 'attente', 'aucun octet tant que le contenu lent n’est pas arrivé');
  assert.ok(premier.value.length > 0);
  libere();
  const morceaux = [Buffer.from(premier.value)];
  for (;;) { const { done, value } = await lecteur.read(); if (done) break; morceaux.push(Buffer.from(value)); }
  const zip = await JSZip.loadAsync(Buffer.concat(morceaux));
  assert.equal(await zip.file('a/premiere.jpg').async('string'), 'photo-1');
  assert.equal(await zip.file('b/seconde.jpg').async('string'), 'photo-2');
  assert.equal(await zip.file('MANIFESTE.txt').async('string'), 'fin');
  assert.equal((await zip.file('a/absente.jpg').async('uint8array')).length, 0);
  assert.equal(Object.keys(zip.files).filter((n) => n.endsWith('/') === false).at(-1), 'MANIFESTE.txt');
});

test('un nom de chantier ne crée ni dossier ni remontée', () => {
  assert.equal(segmentSur('../Chantier A/B'), '__Chantier A_B');
  assert.equal(segmentSur('..'), '_');
  assert.equal(segmentSur(''), '_');
  assert.ok(!segmentSur('x/y\\z:*').includes('/'));
});
