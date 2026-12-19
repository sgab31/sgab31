// Isolated logic tests, not the original YAML/build suite. Node 24 native TS loader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMetadata } from '../src/metadata-normalizer.ts';
import { validateCoherence } from '../src/diagnostics.ts';
import { getApplicableProfiles } from '../src/path-rule-matcher.ts';
const schema = {
 required:['création','type'],optional:['titre','sous_type','domaine','statut','tags','related','custom'],
 order:['création','titre','type','sous_type','domaine','statut','tags','related','custom'],
 types:{création:'datetime',titre:'string',type:'string',sous_type:'string',domaine:'string',statut:'string',tags:'list',related:'list',custom:'string'},
 formats:{création:'DD/MM/YY HH:mm'},renames:{subtype:'sous_type'},enums:{type:['projet','connaissance'],statut:['en_cours','actif']},defaults:{},lists:['tags','related']
};
const profile = (rules, extra={})=>({profileName:'Projects',sourcePath:'rules/Projects.rules.md', rules, ...extra});
const rule=(set, name='Projets')=>({name,target:{folder:'08_Projects',recursive:true},set});
const profiles=[profile([rule({type:{mode:'replace',value:'projet'},titre:{mode:'from-filename'},statut:{mode:'set-if-empty',value:'actif'},tags:{mode:'ensure-list',value:'projet'},domaine:{mode:'from-path-segment',base:'08_Projects',index:0,transform:'slug-lower'}})])];
const file={path:'08_Projects/Développements/Test.md',basename:'Test'};
test('five modes, normalized fields and original input unchanged',()=>{
 const input={custom:'gardé',subtype:'plugin',statut:'En cours',tags:'obsidian',related:['[[A]]','[[A]]'],création:'2026-07-27T08:30:00'};
 const before=JSON.stringify(input);const r=normalizeMetadata(input,schema,profiles,file);
 assert.equal(JSON.stringify(input),before);assert.equal(r.metadata.type,'projet');assert.equal(r.metadata.titre,'Test');assert.equal(r.metadata.statut,'en_cours');assert.equal(r.metadata.sous_type,'plugin');assert.deepEqual(r.metadata.tags,['obsidian','projet']);assert.deepEqual(r.metadata.related,['[[A]]']);assert.equal(r.metadata.domaine,'developpements');assert.equal(r.metadata.création,'27/07/26 08:30');assert.equal(r.metadata.custom,'gardé');assert.deepEqual(Object.keys(r.metadata).slice(0,4),['création','titre','type','sous_type']);
});
test('retained value under set-if-empty is not reported as unknown mode',()=>{
 const r=normalizeMetadata({statut:'actif'},schema,profiles,file);
 assert.equal(r.metadata.statut,'actif');assert.ok(!r.diagnostics.some(x=>x.code==='rules.unknown-mode'));
});
test('disabled direct profile is not applied',()=>{
 const disabled=profile([rule({type:'projet'})],{enabled:false});
 assert.deepEqual(getApplicableProfiles([disabled],file.path),[]);
 assert.equal(normalizeMetadata({},schema,[disabled],file,{addRequired:false}).metadata.type,undefined);
});
test('unknown property kept or moved explicitly',()=>{
 const input={type:'projet',legacy:'important'};
 assert.equal(normalizeMetadata(input,schema,[],file,{addRequired:false}).metadata.legacy,'important');
 const r=normalizeMetadata(input,schema,[],file,{addRequired:false,unknownPolicy:'move-to-audit'});
 assert.equal(r.metadata.legacy,undefined);assert.deepEqual(r.metadata.metadata_cleaner_audit,{unknown:{legacy:'important'}});
});
test('unknown enum not fabricated',()=>{
 const r=normalizeMetadata({type:'documentation'},schema,[],file,{addRequired:false});
 assert.equal(r.metadata.type,'documentation');assert.ok(r.diagnostics.some(x=>x.code==='metadata.invalid-enum'));
});
test('nested wiki links preserved',()=>{
 assert.deepEqual(normalizeMetadata({related:[['Parent']]},schema,[],file,{addRequired:false}).metadata.related,['[[Parent]]']);
});
test('contradictory replacement produces no value and diagnostics',()=>{
 const p=[profile([rule({type:'projet'},'A'),rule({type:'connaissance'},'B')])];
 const r=normalizeMetadata({},schema,p,file,{addRequired:false});
 assert.equal(r.metadata.type,undefined);assert.ok(r.diagnostics.some(x=>x.code==='rules.runtime-contradiction'));assert.ok(validateCoherence(schema,p).some(x=>x.code==='rules.contradiction'));
});
test('diagnostic catches invalid field, mode, enum, list, folder, and include',()=>{
 const p=[profile([rule({inconnu:{mode:'magic',value:'x'},type:'documentation',tags:'tag'})],{include:['Missing']})];
 const result=validateCoherence(schema,p,{folderExists:()=>false});
 for(const code of ['rules.unknown-property','rules.unknown-mode','rules.invalid-enum','rules.list-assigned-scalar','rules.missing-folder','rules.missing-profile'])assert.ok(result.some(x=>x.code===code),code);
});
