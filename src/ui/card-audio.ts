import { checkPitch } from '../domain/card-pitch';
import type { CardNote } from '../domain/cards';
import { timeline } from '../domain/cards';
import { autoCorrelate, freqToMidi, getLevelDbFS } from '../domain/pitch';
import { el } from './dom';
import { loadPiano, pianoTone } from './piano';

interface Session {
  sources: AudioBufferSourceNode[];
  voice: boolean;
  stream?: MediaStream;
  frame?: number;
  timeout?: ReturnType<typeof setTimeout>;
}

export function createCardAudio() {
  let session: Session | null = null;
  let audio: AudioContext | null = null;

  function audioContext(): AudioContext {
    if (!audio || audio.state === 'closed') {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio не поддерживается браузером');
      audio = new Ctor();
    }
    return audio;
  }

  function stop(): void {
    if (!session) return;
    const current = session;
    session = null;
    if (current.frame !== undefined) cancelAnimationFrame(current.frame);
    if (current.timeout !== undefined) clearTimeout(current.timeout);
    for (const source of current.sources) {
      try {
        source.stop();
      } catch {
        // источник уже остановлен
      }
    }
    current.stream?.getTracks().forEach((track) => {
      track.stop();
    });
    document.querySelectorAll('#cards .lit').forEach((e) => {
      e.classList.remove('lit');
    });
    el('tryVoice').textContent = 'Спеть в микрофон';
  }

  async function play(
    notes: readonly CardNote[],
    { slow = false, voice = false }: { slow?: boolean; voice?: boolean } = {},
  ): Promise<void> {
    const cancel = voice && session?.voice;
    stop();
    const status = (text: string) => {
      el('feedback').textContent = text;
    };
    status('');
    if (cancel) return;

    const state: Session = { sources: [], voice };
    session = state;
    const events = timeline(notes, slow || voice, Number(el<HTMLInputElement>('octave').value));
    const last = events.at(-1);
    if (!last) return;
    const length = last.start + last.duration;
    try {
      const ctx = audioContext();
      if (ctx.state !== 'running') await ctx.resume();
      const buffer = await loadPiano(ctx);
      if (state !== session) return;
      const tone = (
        state: Session,
        ctx: AudioContext,
        midi: number,
        when: number,
        duration: number,
      ) => {
        state.sources.push(pianoTone(ctx, ctx.destination, buffer, midi, when, duration));
      };
      let input: AnalyserNode | undefined;
      let buf: Float32Array<ArrayBuffer> | undefined;
      const samples = events.map(() => [] as (number | null)[]);
      if (voice) {
        el('tryVoice').textContent = 'Остановить';
        status('Разреши доступ к микрофону. Запись не сохраняется.');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (state !== session) {
          stream.getTracks().forEach((track) => {
            track.stop();
          });
          return;
        }
        state.stream = stream;
        input = ctx.createAnalyser();
        input.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048;
        ctx.createMediaStreamSource(stream).connect(input);
        buf = new Float32Array(input.fftSize);
        tone(state, ctx, events[0]!.midi, ctx.currentTime + 0.05, 0.7);
        status('Запомни первый звук. Вступай по команде «Пой».');
      }
      const start = ctx.currentTime + (voice ? 1.5 : 0.05);
      if (!voice) {
        status('Воспроизводится напев…');
        for (const e of events) tone(state, ctx, e.midi, start + e.start, e.duration);
      }
      let active: HTMLElement | null | undefined;
      let last = -1;
      function tick(): void {
        const t = ctx.currentTime - start;
        if (t >= length) {
          stop();
          if (!voice) status('Напев завершён. Можно послушать ещё раз.');
          if (voice) {
            const words = { ok: 'точно', missing: 'мало данных', high: 'выше', low: 'ниже' };
            status(
              checkPitch(
                events.map((e) => e.midi),
                samples,
              )
                .map((v, i) => `${events[i]!.name} — ${words[v]}`)
                .join(' · '),
            );
          }
          return;
        }
        if (t >= 0) {
          const i = events.findIndex((e) => t < e.start + e.duration);
          const e = events[i];
          if (e && active !== e.node) {
            active?.classList.remove('lit');
            active = e.node;
            active?.classList.add('lit');
          }
          if (voice && input && buf && t - last >= 0.025) {
            last = t;
            status(`Пой · удар ${1 + Math.floor(t / 0.8)}`);
            input.getFloatTimeDomainData(buf);
            const { freq } = autoCorrelate(buf, ctx.sampleRate);
            samples[i]!.push(freq > 0 && getLevelDbFS(buf) > -55 ? freqToMidi(freq) : null);
          }
        }
        state.frame = requestAnimationFrame(tick);
      }
      state.timeout = setTimeout(
        () => {
          if (session === state) stop();
        },
        length * 1000 + 4000,
      );
      tick();
    } catch {
      if (state !== session) return;
      stop();
      status(
        voice
          ? 'Проверь доступ к микрофону или оцени себя по образцу.'
          : 'Не удалось воспроизвести звук.',
      );
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
    });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', stop);
  }

  return { play, stop };
}
