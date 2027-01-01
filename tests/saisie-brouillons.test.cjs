const test=require('node:test');const assert=require('node:assert/strict');const load=require('./load-ts.cjs');
const B=load('src/lib/visites/brouillons.ts');
const memoire=()=>{const m=new Map();return{m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
const VIDE={remarques:{},renseignements:'',remarquesGenerales:'',delais:{}};

test('Brouillon relu à l’identique, clé retirée quand tout est vide',()=>{
 const s=memoire();
 assert.equal(B.modifierBrouillon(s,'k',b=>({...b,remarques:{p1:'garde-corps absent'}})),true);
 assert.equal(B.lireBrouillon(s,'k').remarques.p1,'garde-corps absent');
 B.modifierBrouillon(s,'k',b=>B.retirerRemarque(b,'p1'));
 assert.equal(s.m.has('k'),false);
});
test('Brouillon illisible ou mal formé : vide, sans exception',()=>{
 for(const brut of ['{','null','[]','"x"','{"remarques":3,"delais":{"a":1}}']){
  const s=memoire();s.setItem('k',brut);
  assert.deepEqual(B.lireBrouillon(s,'k'),VIDE);
 }
});
test('Stockage refusé : false, sans exception',()=>{
 const s={getItem(){throw new Error('x');},setItem(){throw new Error('quota');},removeItem(){throw new Error('x');}};
 assert.deepEqual(B.lireBrouillon(s,'k'),VIDE);
 assert.equal(B.modifierBrouillon(s,'k',b=>({...b,renseignements:'M. Rey'})),false);
 assert.doesNotThrow(()=>B.effacerBrouillon(s,'k'));
});
test('Brouillon absent de la réponse : signalé ; déjà repris ou vide : non',()=>{
 assert.equal(B.remarqueOrpheline('lisse absente','vu avec le chef'),'lisse absente');
 assert.equal(B.remarqueOrpheline('lisse absente',null),'lisse absente');
 assert.equal(B.remarqueOrpheline(' lisse absente ','Constat : lisse absente.'),null);
 assert.equal(B.remarqueOrpheline('   ','x'),null);
 assert.equal(B.remarqueOrpheline(undefined,'x'),null);
});
