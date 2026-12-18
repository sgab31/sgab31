import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExactDuplicateAnalyzer } from '../src/services/analysis/ExactDuplicateAnalyzer.ts';
import { NoteNormalizer } from '../src/services/notes/NoteNormalizer.ts';
function note(path, content) {
 return { path, basename:path.replace(/\.md$/, ''), folder:'', mtime:0,size:content.length,content };
}
test('groups identical bodies despite different YAML', () => {
 const groups = new ExactDuplicateAnalyzer().analyze([
  note('A.md','---\ntitle: A\n---\nMême contenu'),
  note('B.md','---\ntitle: B\n---\nMême   contenu'),
  note('C.md','Autre contenu')]);
 assert.equal(groups.length,1);
 assert.deepEqual(groups[0].members.map(m=>m.path),['A.md','B.md']);
});
test('ignores empty note bodies',()=>{
 assert.deepEqual(new ExactDuplicateAnalyzer().analyze([
  note('A.md','---\ntitle: A\n---\n'),note('B.md','---\ntitle: B\n---\n')]),[]);
});
test('ignores frontmatter, comments and whitespace',()=>{
 const n=new NoteNormalizer();
 assert.equal(n.normalize('---\ntitle: A\n---\n# Titre\n\nTexte   commun<!-- secret -->').text,
 n.normalize('---\ntitle: B\ntags: [x]\n---\n# Titre\nTexte commun').text);
});
test('preserves meaningful markdown content',()=>{
 assert.equal(new NoteNormalizer().normalize('# Alpha\nBeta').text,'# Alpha Beta');
});
test('does not mutate source notes',()=>{
 const notes=Object.freeze([Object.freeze(note('A.md','Texte')),Object.freeze(note('B.md','Texte'))]);
 const before=JSON.stringify(notes);
 new ExactDuplicateAnalyzer().analyze(notes);
 assert.equal(JSON.stringify(notes),before);
});
