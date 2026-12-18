import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {extractScript,readFileSync} from './helpers.mjs';

test('card playback, synthetic two-note response and cancellation',async t=>{
    const script = extractScript(readFileSync('index.html','utf8'));
    const functions = script.slice(script.indexOf('function freqToMidi'),script.indexOf('// ===== Загрузка данных'));
    const dsp = runInNewContext('const MIN_CONFIDENCE=.8, A4_FREQ=440;'+functions+
        ';({midiToFreq,autoCorrelate,getLevelDbFS,freqToMidi})');
    const elements = {octave:{value:'-12'},feedback:{},tryVoice:{}};
    const outputs = [];
    let context, tick, stopped = 0;
    const stream = {getTracks:()=>[{stop(){stopped++}}]};
    const mediaDevices = {getUserMedia:async()=>stream};
    class AudioContext {
        constructor(){context=this; this.currentTime=0; this.sampleRate=48000}
        resume(){}
        createOscillator(){
            const osc = {frequency:{},connect:gain=>gain,start(at){this.at=at},stop(end){this.end=end}};
            outputs.push(osc);
            return osc;
        }
        createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){}}}
        createMediaStreamSource(){return {connect(){}}}
        createAnalyser(){return {getFloatTimeDomainData(buf){
            const hz = dsp.midiToFreq(context.currentTime < 2.3 ? 53 : 52);
            for(let i=0;i<buf.length;i++) buf[i]=.3*Math.sin(2*Math.PI*hz*i/48000);
        }}}
    }
    const dom = {addEventListener(){},querySelectorAll:()=>[]};
    for (const [k,v] of Object.entries({...dsp,document:dom,window:{...dom,AudioContext},
        navigator:{mediaDevices},el:id=>elements[id],requestAnimationFrame:cb=>{tick=cb},cancelAnimationFrame(){}})) {
        const previous = Object.getOwnPropertyDescriptor(globalThis,k);
        Object.defineProperty(globalThis,k,{value:v,configurable:true});
        t.after(()=>previous ? Object.defineProperty(globalThis,k,previous) : delete globalThis[k]);
    }
    const {play,stop}=await import('../app/card-audio.mjs');
    t.after(stop);
    const notes=[{midi:65,name:'фа',beats:1},{midi:64,name:'ми',beats:1}];
    await play(notes,{slow:true});
    assert.deepEqual(outputs.map(o=>o.frequency.value),[dsp.midiToFreq(53),dsp.midiToFreq(52)]);
    assert.equal(outputs[1].at-outputs[0].at,.8);
    await play(notes,{voice:true});
    for(let i=0;i<=42;i++){context.currentTime=1.5+i*.04;tick()}
    assert.equal(elements.feedback.textContent,'фа — точно · ми — точно');
    assert.equal(stopped,1);
    let resolve;
    mediaDevices.getUserMedia = ()=>new Promise(r=>resolve=r);
    const pending = play(notes,{voice:true});
    await Promise.resolve();
    stop();
    resolve(stream);
    await pending;
    assert.equal(stopped,2);
});
