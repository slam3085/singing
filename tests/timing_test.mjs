import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {extractScript,readFileSync} from './helpers.mjs';
import {WAVES as organWAVES, makeWave as organMakeWave} from '../app/synth.mjs';
const src = extractScript(readFileSync('index.html','utf8'));
let tested=0, maxDelay=0;
for (const slug of ['priidite','otche','line-296']) {
    const data=JSON.parse(readFileSync('znamenny/'+slug+'.json'));
    const signs=data.phrases.flatMap(p=>p.signs);
    let time=0;
    const notes=signs.flatMap((sign,index)=>sign.notes.map(n=>{
        const start=time;
        time+=n.durationUnits*data.playback.secondsPerUnit;
        return {start,end:time,index,midi:n.midi};
    }));
    const starts=[], ramps=[], levels=[];
    const selector={value:'legato'};
    const audio={
        currentTime:10,outputLatency:0.045,
        createPeriodicWave(real,imag){
            assert.equal(real.length,imag.length);
            assert.equal(imag[0],0);
            assert.ok(imag[1]>imag[2] && imag[2]>0 && imag[3]>0);
            return {real,imag};
        },
        createOscillator(){
            return {
                setPeriodicWave(wave){this.wave=wave},
                frequency:{
                    setValueAtTime(f){this.initial ??= f},
                    exponentialRampToValueAtTime(f,t){ramps.push({f,t})}
                },
                connect(){},start(t){assert.ok(this.wave?.imag); starts.push({t,f:this.frequency.initial})},
                stop(t){if(t!==undefined) starts.at(-1).end=t}
            };
        },
        createGain(){
            const record=(v,t)=>levels.push({v,t});
            return {context:this,connect(){},gain:{setValueAtTime:record,linearRampToValueAtTime:record}};
        }
    };
    let tick;
    const app=runInNewContext(src.slice(0,src.indexOf('function setMode('))+`
        chant=data;audioContext=audio;buildRefFrames();
        drawGraph=()=>{};
        ({playReference,position:()=>currentSignIndex,refFrames,dtwAlign})
    `,{data,audio,WAVES:organWAVES,makeWave:organMakeWave,localStorage:{getItem:()=>'organ',setItem:()=>{}},requestAnimationFrame(fn){tick=fn;return 1},cancelAnimationFrame(){},
        document:{querySelectorAll:()=>[],getElementById:id=>id==='articulation'?selector:id.startsWith('sign-')?null:{value:30}}});
    for (const mode of ['legato','separate']) {
      selector.value=mode;
      for (const offset of [0,Math.floor(signs.length/2),signs.length-1]){
        starts.length=ramps.length=levels.length=0;
        audio.currentTime=10;
        app.playReference(offset);
        const segment=notes.filter(n=>n.index>=offset);
        const linked=mode==='legato';
        assert.equal(starts.length,linked?1:segment.length);
        const zeros=levels.filter(e=>e.v===0);
        assert.equal(zeros.length,2*starts.length);
        assert.equal(zeros[0].t,10.1);
        assert.ok(Math.abs(zeros.at(-1).t-(10.1+time-segment[0].start))<1e-8);
        let transition=0;
        for(const [i,n] of segment.entries()){
            const scheduled=10.1+n.start-segment[0].start;
            const hz=440*2**((n.midi-69)/12);
            if(!linked || i===0){
                assert.ok(Math.abs(starts[i].t-scheduled)<1e-8);
                assert.ok(Math.abs(starts[i].f-hz)<1e-8);
                const end=linked?time:n.end;
                assert.ok(Math.abs(starts[i].end-(10.1+end-segment[0].start))<1e-8);
            } else if(n.midi!==segment[i-1].midi){
                const ramp=ramps[transition++];
                assert.ok(Math.abs(ramp.t-0.006-scheduled)<1e-8);
                assert.ok(Math.abs(ramp.f-hz)<1e-8);
            }
            // Первый кадр экрана после слышимого начала ноты при 60 Гц.
            const frame=Math.ceil((scheduled+audio.outputLatency)*60)/60;
            audio.currentTime=frame;
            tick();
            assert.equal(app.position(),n.index);
            maxDelay=Math.max(maxDelay,frame-scheduled-audio.outputLatency);
            tested++;
        }
        assert.equal(transition,ramps.length);
      }
    }
    const ref=app.refFrames;
    const path=app.dtwAlign(ref,ref);
    assert.equal(path.length,ref.length);
    assert.ok(path.every(([i,j])=>i===j));
}
console.log(tested,'note starts, max simulated lag at 60 Hz (ms)',(1000*maxDelay).toFixed(2));
