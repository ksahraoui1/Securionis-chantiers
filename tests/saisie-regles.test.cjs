const test=require('node:test');const assert=require('node:assert/strict');const load=require('./load-ts.cjs');
const S=load('src/lib/visites/saisie.ts');
const v={a:'conforme',b:'',c:''};const val=id=>v[id]??'';
test('Saisies sans réponse : seuls les points remplis et non répondus, dans l’ordre',()=>{
 assert.deepEqual(S.sansReponse(['a','b','c'],val,new Set(['c','a','b'])),['b','c']);
 assert.deepEqual(S.sansReponse(['a','b','c'],val,new Set(['a'])),[]);
});
test('Repli : conforme et pas nécessaire seulement',()=>{
 assert.deepEqual(['conforme','pas_necessaire','non_conforme','remarques',''].map(S.estRepliable),[true,true,false,false,false]);
});
test('Point suivant : le prochain sans réponse, en revenant au début',()=>{
 assert.equal(S.pointSuivant(['b','a','c'],val,null),'b');
 assert.equal(S.pointSuivant(['b','a','c'],val,'b'),'c');
 assert.equal(S.pointSuivant(['b','a','c'],val,'c'),'b');
 assert.equal(S.pointSuivant(['a'],val,null),null);
});
test('À traiter : un point répondu après l’activation reste affiché',()=>{
 assert.equal(S.estAffiche('a',null,val),true);
 assert.equal(S.estAffiche('a',new Set(['a']),val),true);
 assert.equal(S.estAffiche('a',new Set(['b']),val),false);
 assert.equal(S.estAffiche('c',new Set(['b']),val),true);
});
test('Lot de photos : on garde ce qui tient dans la limite',()=>{
 assert.deepEqual(S.lotAccepte([1,2,3],8,10),{gardes:[1,2],refuses:1});
 assert.deepEqual(S.lotAccepte([1],10,10),{gardes:[],refuses:1});
 assert.deepEqual(S.lotAccepte([1,2],0,10),{gardes:[1,2],refuses:0});
});
