import { allSigns, buildReference, eventOrigin, positionAt } from '../domain/chant';
import { DTW_HOP_MS } from '../domain/dtw';
import { evaluateSigns } from '../domain/evaluation';
import {
  autoCorrelate,
  describePitch,
  freqToMidi,
  getLevelDbFS,
  midiToFreq,
  PitchTracker,
  signGlyphs,
  type TrackedPitchFrame,
} from '../domain/pitch';
import { SingingCapture } from '../recordings/capture';
import type { Chant, Knowledge, NoteEvent, RefFrame, ScaleDegree, UserFrame } from '../types';
import { el, setStatus } from './dom';
import {
  drawGraph as drawPitchGraph,
  graphWindow,
  type PitchBounds,
  pitchRangeLabel,
} from './graph';
import { createScoreNotation } from './notation';
import { loadPiano, pianoTone } from './piano';
import { createRecordingArchive } from './recordings';
import { outputTime } from './reference-audio';

import { prepareTransition } from './transition';

function createAudioContext(): AudioContext {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('Web Audio не поддерживается браузером');
  return new Ctor();
}

export interface SingScreen {
  loadChant(): Promise<void>;
  leave(): void;
  enter(): void;
  busy(): boolean;
}

export function createSingScreen(onIdle: () => void = () => {}): SingScreen {
  let savingRecordings = 0;
  let fullChant: Chant | null = null;
  let chant: Chant | null = null;
  let scale: ScaleDegree[] | null = null;
  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let micStream: MediaStream | null = null;
  let referenceGain: GainNode | null = null;
  let activeOscillators: AudioBufferSourceNode[] = [];
  let transpose = 0;
  let currentMode = 'learn';
  let isPlaying = false;
  let isRecording = false;
  let recordingTracker: PitchTracker | null = null;
  let capture: SingingCapture | null = null;
  let captureGeneration = 0;
  const recordings = createRecordingArchive();
  let userFrames: UserFrame[] = [];
  let refFrames: RefFrame[] = [];
  let events: NoteEvent[] = [];
  let duration = 0;
  let currentSignIndex = -1;
  let visibleFirst = 0;
  let graphTime = 0;
  let graphBounds: PitchBounds | undefined;
  let recordingSignOffset = 0;
  let lifecycle = 0;
  let pending = false;
  let paused = false;
  let recordingOrigin = 0;
  let recordingStart = 0;
  let rafId: number | null = null;
  let playbackRaf: number | null = null;
  let pianoBuffer: AudioBuffer | undefined;

  const tempoSlider = el<HTMLInputElement>('tempo');
  const pieceSelect = el<HTMLSelectElement>('piece');
  const refVolume = el<HTMLInputElement>('refVolume');
  const micMode = el<HTMLSelectElement>('micMode');
  const utRegister = el<HTMLSelectElement>('utRegister');
  try {
    pieceSelect.value = 'lestvitsa';
    const savedMode = localStorage.getItem('znamenny.micMode');
    if (savedMode === 'headphones') micMode.value = savedMode;
    const savedRegister = localStorage.getItem('znamenny.utRegister');
    if (savedRegister === 'high') utRegister.value = savedRegister;
  } catch {
    /* The selected mode still works without persistent storage. */
  }
  const articulation = el<HTMLSelectElement>('articulation');
  const settingsSheet = el('settingsSheet');
  const sheetScrim = el('sheetScrim');
  const resultsBox = el('resultsBox');
  const resultsScrim = el('resultsScrim');

  function ensureAudioContext(): AudioContext {
    if (!audioContext || audioContext.state === 'closed') audioContext = createAudioContext();
    return audioContext;
  }

  function renderScore(): void {
    const box = el('scoreDisplay');
    visibleFirst = 0;
    box.replaceChildren();
    if (!chant) return;
    const line = document.createElement('div');
    line.className = 'score-line';
    allSigns(chant).forEach((sign, i) => {
      const cell = document.createElement('div');
      cell.className = 'sign-cell';
      cell.id = `sign-${i}`;
      const glyph = document.createElement('div');
      glyph.className = 'sign-glyphs';
      if (sign.notation || sign.vector) {
        glyph.append(createScoreNotation(sign, cell.id));
      } else if (sign.glyphs?.some((g) => g.role === 'pitch-mark')) {
        for (const group of sign.glyphs) {
          const span = document.createElement('span');
          if (group.role === 'pitch-mark') span.className = 'pitch-mark';
          span.textContent = signGlyphs({ glyphs: [group] });
          glyph.append(span);
        }
      } else {
        glyph.textContent = signGlyphs(sign);
      }
      cell.append(glyph);
      const syllable = document.createElement('div');
      syllable.className = 'sign-syllable';
      syllable.textContent = sign.syllable;
      const name = document.createElement('div');
      name.className = 'sign-name';
      name.textContent = sign.name;
      const notes = document.createElement('div');
      notes.className = 'sign-notes';
      notes.id = `notes-${i}`;
      notes.textContent = sign.notes
        .map(
          (note) => scale?.find((step) => step.degree === note.degree)?.name ?? String(note.degree),
        )
        .join(' · ');
      cell.append(syllable, name, notes);
      cell.title = `Степени: ${sign.notes.map((n) => n.degree).join(' → ')}`;
      line.append(cell);
    });
    box.append(line);
    updateScoreRows(0);
  }

  function drawGraph(nowT?: number): void {
    if (nowT !== undefined) graphTime = Math.max(0, nowT);
    const window = graphWindow(
      { scale, events, duration, userFrames, transpose, pitchBounds: graphBounds },
      graphTime,
    );
    graphBounds = window.state.pitchBounds;
    if (graphBounds) el('graphRange').textContent = pitchRangeLabel(graphBounds, scale, transpose);
    drawPitchGraph(el<HTMLCanvasElement>('pitchCanvas'), window.state, graphTime - window.origin);
  }

  function buildRefFrames(): void {
    graphBounds = undefined;
    refFrames = [];
    events = [];
    if (!chant) return;
    const timeline = buildReference(chant, transpose, Number(tempoSlider.value) / 100);
    events = timeline.events;
    refFrames = timeline.refFrames;
    duration = timeline.duration;
  }

  function updateScoreRows(index: number): void {
    const first = Math.floor(Math.max(0, index) / 5) * 5;
    const line = el('scoreDisplay').querySelector<HTMLElement>('.score-line');
    const animate = first === visibleFirst + 5 && index >= 0 && line;
    const finishRows = animate ? prepareTransition(line, 0, line.offsetHeight / 3) : undefined;
    visibleFirst = first;
    document
      .querySelectorAll<HTMLElement>(
        '#scoreDisplay > .score-line:not([data-transition-snapshot]) .sign-cell',
      )
      .forEach((cell, i) => {
        cell.hidden = i < first || i >= first + 15;
        cell.classList.toggle('upcoming', i >= first + 5);
      });
    finishRows?.();
  }

  function highlightSign(i: number): void {
    document
      .querySelectorAll<HTMLElement>(
        '#scoreDisplay > .score-line:not([data-transition-snapshot]) .sign-cell',
      )
      .forEach((c, k) => {
        c.classList.toggle('current', k === i);
        c.classList.toggle('done', k < i);
      });
    currentSignIndex = i;
    updateScoreRows(i);
  }

  function showPosition(t: number): NoteEvent | null {
    const cur = positionAt(events, t);
    const idx = cur?.index ?? -1;
    if (idx !== currentSignIndex) highlightSign(idx);
    drawGraph(t);
    return cur;
  }

  function lockControls(busy: boolean): void {
    document
      .querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(
        '#piece,#micMode,#utRegister,#articulation,#tempo,#btnStart,#btnRepeat',
      )
      .forEach((b) => {
        b.disabled = busy;
      });
    const btnStop = el<HTMLButtonElement>('btnStop');
    const btnStart = el<HTMLButtonElement>('btnStart');
    const cardsTab = el<HTMLButtonElement>('cardsTab');
    btnStop.disabled = !busy;
    btnStart.hidden = busy;
    btnStop.hidden = !busy;
    const pauseButton = el<HTMLButtonElement>('btnPause');
    pauseButton.hidden = !busy;
    pauseButton.disabled = !busy || pending;
    pauseButton.textContent = paused ? 'Продолжить' : 'Пауза';
    cardsTab.disabled = busy;
  }

  function playReference(signStart = 0, recording = false, resumeAt?: number): number {
    const ctx = ensureAudioContext();
    stopReference();
    if (!referenceGain || referenceGain.context !== ctx) {
      referenceGain = ctx.createGain();
      referenceGain.gain.value = Number(refVolume.value) / 100;
      referenceGain.connect(ctx.destination);
    }
    void ctx.resume?.();
    const origin = resumeAt ?? eventOrigin(events, signStart);
    const t0 = ctx.currentTime + 0.1;
    const segment = events.filter((e) => e.index >= signStart && e.end > origin);
    if (!pianoBuffer) throw new Error('Пианино ещё загружается');
    for (const [i, note] of segment.entries()) {
      const next = segment[i + 1];
      const connected =
        articulation.value !== 'separate' && next && Math.abs(next.start - note.end) < 0.001;
      activeOscillators.push(
        pianoTone(
          ctx,
          referenceGain,
          pianoBuffer,
          note.midi,
          t0 + Math.max(note.start, origin) - origin,
          (note.end - Math.max(note.start, origin)) *
            (articulation.value === 'separate' ? 0.85 : 1),
          connected ? Math.min(0.08, (next.end - next.start) / 3) : 0,
        ),
      );
    }
    isPlaying = true;
    lockControls(true);
    if (!recording) {
      el<HTMLButtonElement>('cardsTab').disabled = false;
      const tick = () => {
        const t = outputTime(ensureAudioContext()) - t0 + origin;
        if (t >= duration) {
          stopReference();
          highlightSign(-1);
          drawGraph();
          setStatus('Эталон завершён.', 'info');
          return;
        }
        if (t >= origin) showPosition(t);
        playbackRaf = requestAnimationFrame(tick);
      };
      playbackRaf = requestAnimationFrame(tick);
    }
    return t0;
  }

  function stopReference(): void {
    if (playbackRaf != null) cancelAnimationFrame(playbackRaf);
    playbackRaf = null;
    if (isPlaying || isRecording) lockControls(false);
    isPlaying = false;
    activeOscillators.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // Уже остановлен
      }
    });
    activeOscillators = [];
  }

  async function setupMic(): Promise<void> {
    const ctx = ensureAudioContext();
    if (analyser) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Микрофон недоступен');
    const generation = lifecycle;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: micMode.value !== 'headphones',
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    if (generation !== lifecycle) {
      stream.getTracks().forEach((track) => {
        track.stop();
      });
      throw new Error('Доступ к микрофону отменён');
    }
    micStream = stream;
    const source = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048;
    source.connect(analyser);
  }

  function appendPitchFrame(frame: TrackedPitchFrame | null): void {
    if (!frame) return;
    capture?.filtered(frame);
    userFrames.push({
      t: frame.t,
      midi: frame.freq === null ? null : freqToMidi(frame.freq),
      isPause: frame.freq === null,
    });
  }

  function stopRecording(): void {
    el('statusBar').classList.remove('countdown');
    lifecycle++;
    pending = false;
    paused = false;
    appendPitchFrame(recordingTracker?.flush() ?? null);
    recordingTracker = null;
    const completedCapture = capture;
    const generation = captureGeneration;
    capture = null;
    if (completedCapture) {
      savingRecordings++;
      el('recordingStatus').textContent = 'Сохраняю запись…';
      void completedCapture
        .finish()
        .then(async (take) => {
          await recordings.add(take);
          if (generation === captureGeneration) {
            el('recordingStatus').textContent = completedCapture.audioError
              ? `${completedCapture.audioError}. Доступна диагностика в «Моих записях».`
              : 'Запись готова — откройте «Мои записи».';
          }
        })
        .catch(() => {
          if (generation === captureGeneration)
            el('recordingStatus').textContent = 'Не удалось подготовить запись.';
        })
        .finally(() => {
          savingRecordings--;
          onIdle();
        });
    }
    stopReference();
    lockControls(false);
    isRecording = false;
    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
    queueMicrotask(onIdle);
  }

  function evaluate(signOffset: number): void {
    if (!chant) return;
    const signs = allSigns(chant);
    const { results, scored, goodCount, pct } = evaluateSigns(
      signs,
      events,
      refFrames,
      userFrames,
      signOffset,
    );

    el('scorePercent').textContent = scored ? `${pct}%` : '—';
    const signResults = el('signResults');
    signResults.replaceChildren();
    for (const [i, sign] of signs.entries()) {
      const result = results.find((r) => r.globalIdx === i);
      const row = document.createElement('div');
      row.className = `sign-result ${result?.cls ?? 'unknown'}`;
      const glyph = document.createElement('div');
      glyph.className = 'sign-glyphs';
      if (sign.notation || sign.vector) glyph.append(createScoreNotation(sign, `result-${i}`));
      else glyph.textContent = signGlyphs(sign);
      const label = document.createElement('div');
      label.textContent = sign.syllable;
      row.title = `${sign.name}: ${result?.status ?? 'Без оценки'}`;
      row.append(glyph, label);
      signResults.append(row);
    }
    resultsBox.hidden = false;
    resultsScrim.hidden = false;

    results.forEach((r) => {
      const cell = document.getElementById(`sign-${r.globalIdx}`);
      if (cell) {
        cell.classList.remove('current', 'done');
        cell.classList.add(r.cls);
      }
    });

    setStatus(
      scored
        ? `Совпало ${goodCount} из ${scored} оценённых знамён. Без оценки — ${results.length - scored}.`
        : 'Недостаточно данных для оценки. Проверьте микрофон.',
      (pct ?? 0) >= 80 ? 'good' : (pct ?? 0) >= 50 ? 'info' : 'bad',
    );
  }

  function collectFrames(startTime: number, origin: number, continuing = false): void {
    if (!continuing) userFrames = [];
    recordingTracker = new PitchTracker();
    graphBounds = undefined;
    const ctx = ensureAudioContext();
    const input = analyser;
    if (!input) return;
    const buf = new Float32Array(input.fftSize);
    const offset = recordingSignOffset;
    recordingOrigin = origin;
    recordingStart = startTime;
    let nextSample = origin;
    let lastInput: { db: number; minDb: number } | null = null;
    const tick = () => {
      if (!isRecording) return;
      const t = origin + outputTime(ctx) - startTime;
      if (t < origin) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      if (t >= nextSample) {
        nextSample +=
          ((1 + Math.floor(((t - nextSample) * 1000) / DTW_HOP_MS)) * DTW_HOP_MS) / 1000;
        input.getFloatTimeDomainData(buf);
        const sampledAt = performance.now();
        const db = getLevelDbFS(buf);
        const res = autoCorrelate(buf, ctx.sampleRate);
        lastInput = {
          db,
          minDb: -50,
        };
        capture?.raw(t, res, db, lastInput.minDb, sampledAt);
        appendPitchFrame(recordingTracker?.update(res, db, t, -50) ?? null);
      }
      const cur = showPosition(t);
      let lastVoiced: UserFrame | undefined;
      for (let i = userFrames.length - 1; i >= 0; i--) {
        const frame = userFrames[i]!;
        if (!frame.isPause) {
          lastVoiced = frame;
          break;
        }
      }
      const ind = document.getElementById('liveIndicator');
      if (ind && lastVoiced?.midi != null && lastVoiced.t > t - 0.2 && cur) {
        const errCents = 100 * (lastVoiced.midi - cur.midi);
        const d = describePitch(errCents);
        ind.textContent = d.word;
        ind.className = `live-indicator ${d.cls}`;
        if (d.cls === 'good') {
          setStatus('✓ Ровно', 'good');
        } else if (errCents > 0) {
          setStatus('↑ Выше', 'bad');
        } else {
          setStatus('↓ Ниже', 'bad');
        }
      } else if (ind && cur) {
        const quiet = lastInput !== null && lastInput.db <= lastInput.minDb;
        ind.textContent = quiet ? 'Слишком тихо' : 'Неясная высота';
        ind.className = 'live-indicator none';
        setStatus(
          quiet
            ? 'Микрофон даёт слишком тихий сигнал. Если продолжаете петь, попробуйте наушники.'
            : 'Не удаётся уверенно определить высоту звука.',
          'info',
        );
      }
      if (t >= duration) {
        stopRecording();
        evaluate(offset);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };
    isRecording = true;
    rafId = requestAnimationFrame(tick);
  }

  async function loadChant(): Promise<void> {
    pianoBuffer = await loadPiano(ensureAudioContext());
    if (!scale) {
      const kr = await fetch('./znamenny/knowledge.json');
      if (kr.ok) scale = ((await kr.json()) as Knowledge).scale;
    }
    applyUtRegister();
    const slug = pieceSelect.value;
    const res = await fetch(`./znamenny/${slug}.json`);
    if (!res.ok) throw new Error('Не удалось открыть песнопение');
    const data = (await res.json()) as Chant;
    if (pieceSelect.value !== slug) return;
    fullChant = data;
    selectPart();
  }

  function selectPart(): void {
    if (!fullChant) return;
    chant = fullChant;
    userFrames = [];
    recordingSignOffset = 0;
    currentSignIndex = -1;
    graphTime = 0;
    resultsBox.hidden = true;
    resultsScrim.hidden = true;
    renderScore();
    el('scoreDisplay').scrollLeft = 0;
    buildRefFrames();
    const hz = events.map((e) => Math.round(midiToFreq(e.midi)));
    el('targetRange').textContent = events.length
      ? `Эталон ${Math.min(...hz)}–${Math.max(...hz)} Гц`
      : 'Нет звуков';
    el('chantTitle').textContent =
      `${chant.title} · ${chant.tradition ?? ''} · ${Math.round(duration)} с`;
    el('singTitle').textContent = chant.title;
    drawGraph();
    setMode(currentMode);
  }

  function setMode(mode: string): void {
    currentMode = mode;
    el<HTMLButtonElement>('btnStart').disabled = false;
    setStatus('', '');
  }

  async function countIn(generation: number): Promise<boolean> {
    for (const count of [3, 2, 1]) {
      if (generation !== lifecycle) return false;
      setStatus(String(count), 'info countdown');
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (generation === lifecycle) el('statusBar').classList.remove('countdown');
    return generation === lifecycle;
  }

  async function begin(offset: number): Promise<void> {
    if (pending || isRecording || isPlaying) return;
    const generation = lifecycle;
    pending = true;
    lockControls(true);
    try {
      await setupMic();
      await ensureAudioContext().resume();
      if (!(await countIn(generation))) return;
    } catch (e) {
      if (generation !== lifecycle) return;
      pending = false;
      lockControls(false);
      alert(e instanceof Error ? e.message : String(e));
      onIdle();
      return;
    }
    pending = false;
    resultsBox.hidden = true;
    resultsScrim.hidden = true;
    document.querySelectorAll<HTMLElement>('.sign-cell').forEach((c) => {
      c.classList.remove('done', 'good', 'bad');
    });
    recordingSignOffset = offset;
    highlightSign(-1);
    recordings.pause();
    captureGeneration++;
    capture = new SingingCapture(micStream!, {
      title: chant?.title ?? pieceSelect.value,
      piece: pieceSelect.value,
      sampleRate: ensureAudioContext().sampleRate,
      fftSize: analyser!.fftSize,
      tempo: Number(tempoSlider.value),
      transpose,
      reference: events,
      trackSettings: micStream!.getAudioTracks()[0]?.getSettings() ?? {},
      microphoneMode: micMode.value,
    });
    el('recordingStatus').textContent = capture.audioError
      ? `${capture.audioError}. Сохраню диагностику без аудио.`
      : '● Идёт запись микрофона — даже если линия пропадает.';
    try {
      const start = playReference(offset, true);
      lockControls(true);
      setStatus('Поём!', 'info');
      collectFrames(start, eventOrigin(events, offset));
    } catch (error) {
      stopRecording();
      lockControls(false);
      setStatus(error instanceof Error ? error.message : String(error), 'bad');
    }
  }

  function openSettingsSheet(): void {
    settingsSheet.hidden = false;
    sheetScrim.hidden = false;
  }

  function closeSettingsSheet(): void {
    settingsSheet.hidden = true;
    sheetScrim.hidden = true;
  }

  function closeResults(): void {
    resultsBox.hidden = true;
    resultsScrim.hidden = true;
  }

  function leave(): void {
    recordings.pause();
    lifecycle++;
    pending = false;
    lockControls(false);
    stopRecording();
    closeResults();
    closeSettingsSheet();
    if (micStream) {
      micStream.getTracks().forEach((t) => {
        t.stop();
      });
      micStream = null;
      analyser = null;
    }
  }

  function enter(): void {
    if (fullChant) el('singTitle').textContent = fullChant.title;
    if (chant) drawGraph();
  }

  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave();
  });

  // ===== События =====
  function applyUtRegister(): void {
    const high = utRegister.value === 'high';
    // Grigoriev, p. 10: the ut of the dark concord is B-flat2 / B-flat3.
    const sourceUt = scale?.find((step) => step.degree === 4)?.midiExample ?? 60;
    transpose = (high ? 58 : 46) - sourceUt;
    el('utRegisterHelp').textContent = high
      ? 'Ут мрачного согласия: си-бемоль малой октавы (233,1 Гц).'
      : 'Ут мрачного согласия: си-бемоль большой октавы (116,5 Гц).';
  }

  utRegister.addEventListener('change', () => {
    applyUtRegister();
    selectPart();
    try {
      localStorage.setItem('znamenny.utRegister', utRegister.value);
    } catch {
      /* The selected register still works without persistent storage. */
    }
  });

  tempoSlider.addEventListener('input', () => {
    el('tempoValue').textContent = `${tempoSlider.value}%`;
    selectPart();
  });

  refVolume.addEventListener('input', (e) => {
    const value = (e.target as HTMLInputElement).value;
    el('refVolumeValue').textContent = `${value}%`;
    if (referenceGain && audioContext) {
      referenceGain.gain.setTargetAtTime(Number(value) / 100, audioContext.currentTime, 0.01);
    }
  });

  micMode.addEventListener('change', () => {
    micStream?.getTracks().forEach((track) => {
      track.stop();
    });
    micStream = null;
    analyser = null;
    try {
      localStorage.setItem('znamenny.micMode', micMode.value);
    } catch {
      /* Recording remains available when storage is disabled. */
    }
    setStatus('Режим микрофона изменён.', 'info');
  });

  const start = () => void begin(0);
  el('btnStart').addEventListener('click', start);
  el('btnRepeat').addEventListener('click', closeResults);
  el('btnPause').addEventListener('click', async () => {
    if (pending) return;
    if (paused) {
      const generation = lifecycle;
      pending = true;
      lockControls(true);
      if (!(await countIn(generation))) return;
      pending = false;
      paused = false;
      capture?.resume();
      const start = playReference(recordingSignOffset, true, graphTime);
      collectFrames(start, graphTime, true);
      lockControls(true);
      el('recordingStatus').textContent = '● Идёт запись микрофона — даже если линия пропадает.';
      setStatus('Поём!', 'info');
      return;
    }
    if (!isRecording) return;
    const position = Math.min(
      duration,
      Math.max(
        recordingOrigin,
        recordingOrigin + outputTime(ensureAudioContext()) - recordingStart,
      ),
    );
    appendPitchFrame(recordingTracker?.flush() ?? null);
    recordingTracker = null;
    isRecording = false;
    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
    stopReference();
    capture?.pause();
    paused = true;
    showPosition(position);
    lockControls(true);
    el('recordingStatus').textContent = 'Запись на паузе.';
    setStatus('Пауза', 'info');
  });
  el('btnStop').addEventListener('click', () => {
    stopRecording();
    highlightSign(-1);
    drawGraph();
    setStatus('Остановлено.', 'info');
  });
  pieceSelect.addEventListener('change', () => {
    try {
      localStorage.setItem('znamenny.piece', pieceSelect.value);
    } catch {
      /* Selection remains available without persistent storage. */
    }
    void loadChant().catch((e: unknown) =>
      setStatus(e instanceof Error ? e.message : String(e), 'bad'),
    );
  });

  el('gearBtn').addEventListener('click', openSettingsSheet);
  el('sheetDone').addEventListener('click', closeSettingsSheet);
  sheetScrim.addEventListener('click', closeSettingsSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!settingsSheet.hidden) closeSettingsSheet();
    else if (!resultsBox.hidden) closeResults();
  });

  el('resultsClose').addEventListener('click', closeResults);
  resultsScrim.addEventListener('click', closeResults);
  window.addEventListener('resize', () => {
    if (chant) drawGraph();
  });

  return {
    busy: () => pending || paused || isRecording || savingRecordings > 0,
    loadChant,
    leave,
    enter,
  };
}
