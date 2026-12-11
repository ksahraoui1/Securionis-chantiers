const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-ts.cjs');
const {
  estimerAjustement,
  geometrieDepuisSimilitude,
  appliquerSimilitude,
  similitudeMoindresCarres,
} = load('src/lib/comparaison/ajustement-calques.ts');

// Générateur déterministe pour les jeux d'essai.
function hasard(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Ce que fait OpenSeadragon d'un point du calque du dessus : largeur, puis
 * position du coin supérieur gauche, puis rotation (horaire, y vers le bas)
 * autour du centre des bornes non tournées.
 */
function osd(geometrie, rapport, x) {
  const w = geometrie.largeur;
  const cx = geometrie.position.x + w / 2;
  const cy = geometrie.position.y + (w * rapport) / 2;
  const px = geometrie.position.x + w * x.x - cx;
  const py = geometrie.position.y + w * x.y - cy;
  const a = (geometrie.rotation * Math.PI) / 180;
  return { x: cx + Math.cos(a) * px - Math.sin(a) * py, y: cy + Math.sin(a) * px + Math.cos(a) * py };
}

const VRAIE = { echelle: 1.53, angle: (12.3 * Math.PI) / 180, tx: 0.08, ty: -0.05 };

function paires(similitude, n, bruit, aleatoire, decalageDessus = { x: 0, y: 0 }) {
  const r = hasard(aleatoire);
  return Array.from({ length: n }, () => {
    const dessus = { x: decalageDessus.x + r() * 0.6, y: decalageDessus.y + r() * 0.4 };
    const p = appliquerSimilitude(similitude, dessus);
    return { dessus, dessous: { x: p.x + (r() - 0.5) * bruit, y: p.y + (r() - 0.5) * bruit } };
  });
}

function aberrantes(n, graine) {
  const r = hasard(graine);
  return Array.from({ length: n }, () => ({
    dessus: { x: r(), y: r() * 0.7 },
    dessous: { x: r(), y: r() * 0.7 },
  }));
}

test('ajustement : la géométrie posée dans OpenSeadragon reproduit la similitude', () => {
  for (const rapport of [0.7, 1, 1.414]) {
    for (const deg of [0, 12.3, 90, -90, 179.9, -47]) {
      const s = { echelle: 0.62, angle: (deg * Math.PI) / 180, tx: 0.3, ty: 0.12 };
      const g = geometrieDepuisSimilitude(s, rapport);
      assert.equal(g.largeur, 0.62);
      assert.equal(g.rotation, deg);
      for (const x of [{ x: 0, y: 0 }, { x: 1, y: rapport }, { x: 0.3, y: 0.8 }]) {
        const attendu = appliquerSimilitude(s, x);
        const obtenu = osd(g, rapport, x);
        assert.ok(Math.hypot(attendu.x - obtenu.x, attendu.y - obtenu.y) < 1e-9, `${deg}° ${rapport}`);
      }
    }
  }
});

test('ajustement : un angle hors de ±180° est ramené dans l’intervalle', () => {
  const s = { echelle: 1, angle: (350 * Math.PI) / 180, tx: 0, ty: 0 };
  const g = geometrieDepuisSimilitude(s, 1);
  assert.equal(g.rotation, -10);
  const attendu = appliquerSimilitude(s, { x: 0.2, y: 0.9 });
  const obtenu = osd(g, 1, { x: 0.2, y: 0.9 });
  assert.ok(Math.hypot(attendu.x - obtenu.x, attendu.y - obtenu.y) < 1e-9);
});

test('ajustement : une rotation nulle n’est jamais un zéro négatif', () => {
  const g = geometrieDepuisSimilitude({ echelle: 1.5, angle: -1e-6, tx: 0, ty: 0 }, 1);
  assert.ok(Object.is(g.rotation, 0));
});

test('ajustement : moindres carrés exacts sur des paires sans bruit', () => {
  const s = similitudeMoindresCarres(paires(VRAIE, 20, 0, 3));
  assert.ok(Math.abs(s.echelle - VRAIE.echelle) < 1e-9);
  assert.ok(Math.abs(s.angle - VRAIE.angle) < 1e-9);
  assert.ok(Math.abs(s.tx - VRAIE.tx) < 1e-9 && Math.abs(s.ty - VRAIE.ty) < 1e-9);
});

test('ajustement : retrouve la similitude malgré 70 % de paires aberrantes', () => {
  const jeu = [...paires(VRAIE, 60, 0.002, 7), ...aberrantes(140, 8)];
  const r = estimerAjustement(jeu);
  assert.equal(r.ok, true);
  const a = r.ajustement;
  assert.ok(Math.abs(a.similitude.echelle - VRAIE.echelle) < 0.01, `échelle ${a.similitude.echelle}`);
  assert.ok(Math.abs(a.similitude.angle - VRAIE.angle) < 0.005);
  assert.ok(a.concordants >= 55 && a.concordants <= 70);
  assert.equal(a.total, 200);
  assert.equal(a.ambigu, false);
  assert.equal(a.confiance, 'moyenne');
});

test('ajustement : refuse de conclure sans points communs', () => {
  // 20 paires justes noyées dans 3 000 : sous 1 %, le hasard pourrait en faire autant.
  assert.equal(estimerAjustement([...paires(VRAIE, 20, 0.002, 12), ...aberrantes(3000, 13)]).ok, false);
  const r = estimerAjustement(aberrantes(200, 11));
  assert.equal(r.ok, false);
  assert.match(r.raison, /trop peu de points communs/);
  assert.equal(estimerAjustement([]).ok, false);
});

test('ajustement : deux dessins semblables sur la feuille sont signalés comme ambigus', () => {
  // Le même dessin du dessus correspond à deux endroits du dessous (rez et étage).
  const ailleurs = { ...VRAIE, tx: VRAIE.tx + 0.45 };
  const jeu = [...paires(VRAIE, 50, 0.002, 21), ...paires(ailleurs, 45, 0.002, 22), ...aberrantes(60, 23)];
  const r = estimerAjustement(jeu);
  assert.equal(r.ok, true);
  assert.equal(r.ajustement.ambigu, true);
  assert.equal(r.ajustement.confiance, 'faible');
});

test('ajustement : hors des bornes d’échelle de l’interface, rien n’est retenu', () => {
  const geant = { echelle: 6, angle: 0, tx: 0, ty: 0 };
  assert.equal(estimerAjustement(paires(geant, 80, 0, 31)).ok, false);
});
