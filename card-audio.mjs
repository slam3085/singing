import {timeline} from './card-lessons.mjs';
import {checkPitch} from './card-pitch.mjs';

let session, audio;

export function stop() {
    if (!session) return;
    cancelAnimationFrame(session.frame);
    clearTimeout(session.timeout);
    session.sources.forEach(source => source.stop());
    session.stream?.getTracks().forEach(track => track.stop());
    session = null;
    document.querySelectorAll('#cards .lit').forEach(e => e.classList.remove('lit'));
    el('tryVoice').textContent = 'Спеть в микрофон';
}

function tone(state, midi, when, duration) {
    const source = audio.createOscillator(), gain = audio.createGain();
    source.frequency.value = midiToFreq(midi);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(.18, when+.025);
    gain.gain.setValueAtTime(.18, when+duration-.06);
    gain.gain.linearRampToValueAtTime(0, when+duration);
    source.connect(gain).connect(audio.destination);
    source.start(when);
    source.stop(when+duration);
    state.sources.push(source);
}

export async function play(notes, {slow=false, voice=false}={}) {
    const cancel = voice && session?.voice;
    stop();
    const status = text => el('feedback').textContent = text;
    status('');
    if (cancel) return;
    const state = session = {sources:[], voice};
    const events = timeline(notes, slow || voice, Number(el('octave').value));
    const length = events.at(-1).start + events.at(-1).duration;
    try {
        audio ??= new (window.AudioContext || window.webkitAudioContext)();
        await audio.resume();
        if (state !== session) return;
        let input, buf;
        const samples = events.map(() => []);
        if (voice) {
            el('tryVoice').textContent = 'Остановить';
            status('Разреши доступ к микрофону. Запись не сохраняется.');
            const stream = await navigator.mediaDevices.getUserMedia({audio:true});
            if (state !== session) {
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            state.stream = stream;
            input = audio.createAnalyser();
            input.fftSize = audio.sampleRate > 64000 ? 4096 : 2048;
            audio.createMediaStreamSource(stream).connect(input);
            buf = new Float32Array(input.fftSize);
            tone(state, events[0].midi, audio.currentTime+.05, .7);
            status('Запомни первый звук. Вступай по команде «Пой».');
        }
        const start = audio.currentTime + (voice ? 1.5 : .05);
        if (!voice) events.forEach(e => tone(state,e.midi,start+e.start,e.duration));
        let active, last = -1;
        function tick() {
            const t = audio.currentTime-start;
            if (t >= length) {
                stop();
                if (voice) {
                    const words = {ok:'точно', missing:'мало данных', high:'выше', low:'ниже'};
                    status(checkPitch(events.map(e=>e.midi),samples)
                        .map((v,i)=>events[i].name + ' — ' + words[v]).join(' · '));
                }
                return;
            }
            if (t >= 0) {
                const i = events.findIndex(e => t < e.start+e.duration);
                const e = events[i];
                if (active !== e.node) {
                    active?.classList.remove('lit');
                    active = e.node;
                    active?.classList.add('lit');
                }
                if (voice && t-last >= .025) {
                    last = t;
                    status('Пой · удар ' + (1+Math.floor(t/.8)));
                    input.getFloatTimeDomainData(buf);
                    const {freq} = autoCorrelate(buf,audio.sampleRate);
                    samples[i].push(freq > 0 && getLevelDbFS(buf)>-55 ? freqToMidi(freq) : null);
                }
            }
            state.frame = requestAnimationFrame(tick);
        }
        state.timeout = setTimeout(()=>{if (session === state) stop()}, length*1000+4000);
        tick();
    } catch {
        if (state !== session) return;
        stop();
        status(voice ? 'Проверь доступ к микрофону или оцени себя по образцу.' : 'Не удалось воспроизвести звук.');
    }
}
document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop() });
window.addEventListener('pagehide',stop);
