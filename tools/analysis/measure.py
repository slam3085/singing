"""python analysis/measure.py dr.mp3 sret.mp3 pomor.mp3 (numpy, praat-parselmouth, ffmpeg, node)"""
from pathlib import Path
import numpy as np
import parselmouth as pm
import subprocess,sys,json,hashlib
root=Path(__file__).resolve().parents[2]
# Use the actual detector shipped in the page, centred on each analysis instant.
js="""
const html=require('fs').readFileSync('index.html','utf8');
const code=html.slice(html.indexOf('const A4_FREQ'),html.indexOf('async function loadChant'));
const detect=Function(code+';return b=>{const db=getLevelDbFS(b);const r=autoCorrelate(b,48000);return [r.confidence>MIN_CONFIDENCE && r.freq>0 ? freqToMidi(r.freq):null,db]}')();
const raw=require('fs').readFileSync(0);
const pcm=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
let result=[];
for(let i=1200;i+1024<=pcm.length;i+=1200)result.push(detect(pcm.slice(i-1024,i+1024)));
console.log(JSON.stringify(result))
"""
def analyze(path,seconds):
    pcm=subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-t',str(seconds),'-ar','48000','-ac','1','-f','f32le','-'])
    x=np.frombuffer(pcm,'<f4')
    p=pm.Sound(x,48000).to_pitch_ac(time_step=.005,pitch_floor=72,pitch_ceiling=540)
    app,db=np.array(json.loads(subprocess.check_output(['node','-e',js],cwd=root,input=pcm)),float).T
    t=np.arange(1,len(db)+1)*.025
    k=np.rint((t-p.x1)/p.dx).astype(int).clip(0,p.n_frames-1)
    f=p.selected_array['frequency'][k]
    ref=np.where(f>0,69+12*np.log2(np.maximum(1,f)/440),np.nan)
    # No microphone calibration on a file. Estimate typical singing level from voiced frames.
    gate=np.median(db[np.isfinite(app)])-15
    app[db<=gate]=np.nan
    ok=np.isfinite(ref)
    both=ok & np.isfinite(app)
    delta=100*np.abs(ref[both]-app[both])
    stats=dict(sha=hashlib.sha256(Path(path).read_bytes()).hexdigest(),duration=round(len(x)/48000,2),gate=round(float(gate),1),
        praat=int(ok.sum()),both=int(both.sum()),within=int((delta<=50).sum()),octave=int((abs(delta-1200)<50).sum()),median=round(float(np.median(delta)),1))
    print(stats)
    return stats,t,ref,app

def num(x):return round(float(x),2) if np.isfinite(x) else None
if __name__=='__main__':
    dr,sret,pomor=sys.argv[1:]
    stats,t,ref,app=analyze(dr,74)
    data={'stats':[stats,analyze(sret,42)[0],analyze(pomor,30)[0]],'phrases':[]}
    chant=json.loads((root/'znamenny/priidite.json').read_text())
    # Four distinct vocal sections. Compare only the first three, in order.
    for phrase,(left,right) in zip(chant['phrases'],[(0,13),(13,29),(29,50)]):
        active=t[(t>left)&(t<right)&np.isfinite(ref)]
        a,b=active[0],active[-1]
        notes=[]
        end=0
        for sign in phrase['signs']:
            for n in sign['notes']:
                end+=n['durationUnits']*chant['playback']['secondsPerUnit']
                notes.append([round(end,3),n['midi'],sign['syllable']])
        sel=(t>=a)&(t<=b)
        target=np.array([note[1] for note in notes])[np.searchsorted([n[0] for n in notes],(t[sel]-a)*end/(b-a)).clip(max=len(notes)-1)]
        diff=ref[sel]-target
        offset=np.nanmedian(diff)
        err=100*np.abs(diff-offset)
        hit=num(100*np.nanmean((err[np.isfinite(err)]<=50)))
        print(a,b,b-a,end,offset,hit)
        data['phrases'].append(dict(start=num(a),stop=num(b),notes=notes,offset=num(offset),hit=hit,
          points=[[round(float(u),3),num(v),num(w)] for u,v,w in zip(t[sel]-a,ref[sel],app[sel])]))
    (root/'tools/analysis/measurements.json').write_text(json.dumps(data,ensure_ascii=False,allow_nan=False))
