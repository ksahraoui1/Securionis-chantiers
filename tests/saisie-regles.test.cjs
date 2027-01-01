const test=require('node:test');const assert=require('node:assert/strict');const load=require('./load-ts.cjs');
const S=load('src/lib/visites/saisie.ts');
const v={a:'conforme',b:'',c:''};const val=id=>v[id]??'';
test('Saisies sans réponse : seuls les points remplis et non répondus, dans l’ordre',()=>{
 assert.deepEqual(S.sansReponse(['a','b','c'],val,new Set(['c','a','b'])),['b','c']);
 assert.deepEqual(S.sansReponse(['a','b','c'],val,new Set(['a'])),[]);
});
