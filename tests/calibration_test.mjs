import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {extractScript,readFileSync} from './helpers.mjs';

const script=extractScript(readFileSync('index.html','utf8'));
const piece=JSON.parse(readFileSync('znamenny/priidite.json','utf8'));
const {autoCorrelate,voiceProfile,fitVoice,freqToMidi,midiToFreq}=runInNewContext(
    script.slice(0,script.indexOf('function setMode('))+
    '({autoCorrelate,voiceProfile,fitVoice,freqToMidi,midiToFreq})');
let worst=0;
for(const sr of [44100,48000,96000]){
    const length=sr>64000?4096:2048;
    assert.equal(autoCorrelate(new Float32Array(length),sr).freq,-1);
    for(const hz of [82,98,110,130,147,175,220,350,440]){
        const frames=[];
        for(let i=0;i<24;i++){
            const data=Float32Array.from({length},(_,j)=>{
                const phase=2*Math.PI*hz*j/sr+i*.8;
                return .1*Math.sin(phase)+(i%2?.18:0)*Math.sin(2*phase)+.01;
            });
            const result=autoCorrelate(data,sr);
            assert.ok(result.confidence>.8);
            worst=Math.max(worst,Math.abs(1200*Math.log2(result.freq/hz)));
            frames.push({midi:freqToMidi(result.freq),db:-20});
        }
        const profile=voiceProfile([...frames,{midi:90,db:-5}]);
        assert.equal(profile.level,-20);
        const shift=fitVoice(profile.midi,piece);
        assert.ok(Math.abs(63.5+shift-freqToMidi(hz))<.51);
        if(hz===110) assert.equal(shift,-18);
    }
}
assert.equal(voiceProfile([]),null);
assert.equal(voiceProfile(Array.from({length:50},(_,i)=>({midi:40+i%10,db:-20}))),null);
assert.ok(worst<2);
console.log('Maximum synthetic error (cents)',worst.toFixed(2));
