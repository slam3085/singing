import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exercise,lessons,timeline} from '../app/card-lessons.mjs';
const read = slug=>JSON.parse(readFileSync(new URL('../znamenny/'+slug+'.json',import.meta.url)));
const data = read('knowledge');

for (const [id,sign] of Object.entries(data.signs)) test(sign.name,()=>{
    const notes = exercise(id,data);
    assert.deepEqual(notes.map(n=>n.beats),['eye','dove'].includes(id)?[1,1]:[2]);
    for (const slow of [true,false]) {
        const events = timeline(notes,slow,-12);
        assert.equal(events.at(-1).start+events.at(-1).duration,slow?1.6:.8);
        assert.deepEqual(events.map(e=>e.midi),notes.map(n=>data.scale[n.degree-1].midiExample-12));
    }
    if (!lessons[id][3]) return;
    const [slug,p,i] = lessons[id][3];
    const s = read(slug).phrases[p].signs[i];
    assert.equal(s.name,sign.name);
    assert.equal(s.verification,'manual_required');
    assert.deepEqual(s.notes.map(n=>n.degree),id==='eye'?[7,5]:notes.map(n=>n.degree));
    if(id==='eye') assert.deepEqual(notes.map(n=>n.degree),[7,6]);
});
