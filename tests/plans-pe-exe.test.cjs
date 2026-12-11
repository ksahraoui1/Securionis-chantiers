const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-ts.cjs');
const { versionSuivante, versionPrecedente, estPlanComparable } = load('src/lib/utils/plans-pe-exe.ts');

const docs = [
  { id: 'pe1', plan_type: 'PE', plan_version: 1 },
  { id: 'pe3', plan_type: 'PE', plan_version: 3 },
  { id: 'exe1', plan_type: 'EXE', plan_version: 1 },
  { id: 'libre', plan_type: null, plan_version: null },
];

test('plans PE/EXE : prochaine version libre par type', () => {
  assert.equal(versionSuivante(docs, 'PE'), 4);
  assert.equal(versionSuivante(docs, 'EXE'), 2);
  assert.equal(versionSuivante([], 'PE'), 1);
  // Remarquer un document ne le compte pas contre lui-même
  assert.equal(versionSuivante(docs, 'PE', 'pe3'), 2);
});

test('plans PE/EXE : chaînage sur la version précédente du même type', () => {
  assert.equal(versionPrecedente(docs, 'PE', 4), 'pe3');
  assert.equal(versionPrecedente(docs, 'PE', 3, 'pe3'), 'pe1');
  assert.equal(versionPrecedente(docs, 'PE', 1), null);
  assert.equal(versionPrecedente(docs, 'EXE', 2), 'exe1');
  // Jamais chaîné sur soi-même
  assert.equal(versionPrecedente([{ id: 'a', plan_type: 'PE', plan_version: 1 }], 'PE', 2, 'a'), null);
});

test('plans PE/EXE : seuls PDF et images sont comparables', () => {
  for (const nom of ['plan.pdf', 'PLAN.PDF', 'a.jpg', 'a.jpeg', 'a.png']) assert.ok(estPlanComparable(nom), nom);
  for (const nom of ['plan.dwg', 'plan.docx', 'pdf', '', null, undefined]) assert.equal(estPlanComparable(nom), false, String(nom));
});
