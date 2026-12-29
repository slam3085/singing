import { allSigns, buildReference, frameSlot, positionAt } from '../domain/chant';
import { evaluateSigns } from '../domain/evaluation';
import {
  autoCorrelate,
  describePitch,
  freqToMidi,
  getLevelDbFS,
  midiToFreq,
  PitchTracker,
  type TrackedPitchFrame,
  utTranspose,
} from '../domain/pitch';
import { SingingCapture } from '../recordings/capture';
import type { Chant, Knowledge, NoteEvent, RefFrame } from '../types';
import { el, setStatus } from './dom';
import {
  drawGraph as drawPitchGraph,
  type GraphFrame,
  graphWindow,
  type PitchBounds,
  pitchRangeLabel,
} from './graph';
import { prepareNotation } from './notation';
import { loadPiano, pianoTone } from './piano';
import { createRecordingArchive } from './recordings';
import { outputTime } from './reference-audio';
import {
  type PracticePart,
  populateParts,
  rangeLabel,
  renderPractice,
  selectedPart,
} from './singing-practice';
import { renderReading, renderResults } from './singing-results';
import { prepareTransition } from './transition';

const MIN_DB = -50;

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

interface Microphone {
  stream: MediaStream;
  track: MediaStreamTrack;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

export function createSingScreen(onIdle: () => void = () => {}): SingScreen {
  let savingRecordings = 0;
  let part: PracticePart = { start: 0, end: 0 };
  let chant: Chant | null = null;
  let chantLoad = 0;
  let knowledge: Knowledge | null = null;
  let audioContext: AudioContext | null = null;
  let mic: Microphone | null = null;
  let referenceGain: GainNode | null = null;
  let activeOscillators: AudioBufferSourceNode[] = [];
  let transpose = 0;
  let isPlaying = false;
  let isRecording = false;
  let recordingTracker: PitchTracker | null = null;
  let capture: SingingCapture | null = null;
  let captureGeneration = 0;
  const recordings = createRecordingArchive();
  let userFrames: GraphFrame[] = [];
  let lastSampleSlot = -1;
  let refFrames: RefFrame[] = [];
  let events: NoteEvent[] = [];
  let duration = 0;
  let currentSignIndex = -1;
  let visibleFirst = 0;
  let graphTime = 0;
  let graphBounds: PitchBounds | undefined;
  let lifecycle = 0;
  let pending = false;
  let paused = false;
  let recordingOrigin = 0;
  let recordingStart = 0;
  let rafId: number | null = null;
  let playbackRaf: number | null = null;
  let pianoBuffer: AudioBuffer | undefined;

  const partSelect = el<HTMLSelectElement>('chantPart');
  const neighbours = el<HTMLInputElement>('withNeighbours');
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
  const chantReading = el<HTMLDetailsElement>('chantReading');

  function ensureAudioContext(): AudioContext {
    if (!audioContext || audioContext.state === 'closed') audioContext = createAudioContext();
    return audioContext;
  }

  function renderScore(): void {
    const box = el('scoreDisplay');
    visibleFirst = 0;
    box.replaceChildren();
    chantReading.hidden = true;
    chantReading.replaceChildren();
    el('partControls').hidden = !chant;
    el('signGuide').hidden = !chant || part.focus === undefined;
    if (!chant) return;
    el('wholeChant').hidden = partSelect.value === 'all';
    const signs = allSigns(chant);
    renderReading(chantReading, chant, signs.slice(part.start, part.end), part.start);
    box.append(
      renderPractice(signs, part, knowledge, (index) => {
        partSelect.value = `sign-${index + 1}`;
        partSelect.focus({ preventScroll: true });
        selectPart();
      }),
    );
    updateScoreRows(-1);
  }

  function drawGraph(nowT?: number): void {
    if (nowT !== undefined) graphTime = Math.max(0, nowT);
    const scale = knowledge?.scale ?? null;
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
    const timeline = buildReference(chant, transpose, Number(tempoSlider.value) / 100, part);
    events = timeline.events;
    refFrames = timeline.refFrames;
    duration = timeline.duration;
  }

  function updateScoreRows(index: number): void {
    if (part.focus !== undefined) return;
    const first = Math.floor(Math.max(0, index - part.start) / 5) * 5;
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
      .forEach((cell) => {
        const index = Number(cell.dataset.index);
        cell.classList.toggle('current', index === i);
        cell.classList.toggle('done', index >= part.start && index < i);
      });
    currentSignIndex = i;
    updateScoreRows(i);
  }

  function showPosition(t: number, cur = positionAt(events, t)): void {
    const idx = cur?.index ?? -1;
    if (idx !== currentSignIndex) highlightSign(idx);
    drawGraph(t);
  }

  function lockControls(busy: boolean, listening = false): void {
    document
      .querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(
        '#piece,#micMode,#utRegister,#articulation,#tempo,#btnRepeat,#chantPart,#wholeChant,#withNeighbours,#scoreDisplay button',
      )
      .forEach((b) => {
        b.disabled = busy;
      });
    const btnStop = el<HTMLButtonElement>('btnStop');
    const btnStart = el<HTMLButtonElement>('btnStart');
    const btnListen = el<HTMLButtonElement>('btnListen');
    btnListen.disabled = btnStart.disabled = busy || !chant;
    btnListen.hidden = busy;
    const cardsTab = el<HTMLButtonElement>('cardsTab');
    btnStop.disabled = !busy;
    btnStart.hidden = busy;
    btnStop.hidden = !busy;
    const pauseButton = el<HTMLButtonElement>('btnPause');
    pauseButton.hidden = !busy || listening;
    pauseButton.disabled = !busy || pending;
    pauseButton.textContent = paused ? 'Продолжить' : 'Пауза';
    cardsTab.disabled = busy && !listening;
  }

  function playReference(recording: boolean, origin = 0): number {
    const ctx = ensureAudioContext();
    stopReference();
    if (!referenceGain || referenceGain.context !== ctx) {
      referenceGain = ctx.createGain();
      referenceGain.gain.value = Number(refVolume.value) / 100;
      referenceGain.connect(ctx.destination);
    }
    const t0 = ctx.currentTime + 0.1;
    const segment = events.filter((e) => e.end > origin);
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
    lockControls(true, !recording);
    if (!recording) {
      const tick = () => {
        const t = outputTime(ensureAudioContext()) - t0 + origin;
        if (t >= duration) {
          stopReference();
          highlightSign(-1);
          drawGraph(0);
          setStatus('Эталон завершён.', 'info');
          onIdle();
          return;
        }
        if (t >= origin) showPosition(t);
        playbackRaf = requestAnimationFrame(tick);
      };
      playbackRaf = requestAnimationFrame(tick);
    }
    return t0;
  }

  async function listen(): Promise<void> {
    if (!chant || pending || isRecording || isPlaying || paused) return;
    const generation = lifecycle;
    pending = true;
    lockControls(true, true);
    recordings.pause();
    chantReading.open = false;
    try {
      await ensureAudioContext().resume();
      if (generation !== lifecycle) return;
      pending = false;
      userFrames = [];
      graphBounds = undefined;
      resetScore();
      drawGraph(0);
      playReference(false);
      setStatus('Слушаем эталон', 'info');
    } catch (error) {
      if (generation !== lifecycle) return;
      stopRecording();
      setStatus(error instanceof Error ? error.message : String(error), 'bad');
    }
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

  function onMicEnded(): void {
    stopRecording();
    setStatus('Микрофон отключён. Проверьте подключение и начните заново.', 'bad');
  }

  function releaseMic(): void {
    if (!mic) return;
    mic.track.removeEventListener('ended', onMicEnded);
    mic.source.disconnect();
    mic.analyser.disconnect();
    stopTracks(mic.stream);
    mic = null;
  }

  async function setupMic(generation: number): Promise<void> {
    const ctx = ensureAudioContext();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Микрофон недоступен');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: micMode.value !== 'headphones',
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    if (generation !== lifecycle) {
      stopTracks(stream);
      return;
    }
    try {
      const track = stream.getAudioTracks()[0];
      if (track?.readyState !== 'live') throw new Error('Микрофон недоступен');
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048;
      source.connect(analyser);
      mic = { stream, track, source, analyser };
      track.addEventListener('ended', onMicEnded);
    } catch (error) {
      stopTracks(stream);
      throw error;
    }
  }

  function appendPitchFrame(frame: TrackedPitchFrame | null): void {
    if (!frame) return;
    capture?.filtered(frame);
    userFrames.push({
      t: frame.t,
      slot: lastSampleSlot,
      segmentStart: recordingOrigin,
      midi: frame.freq === null ? null : freqToMidi(frame.freq),
      isPause: frame.freq === null,
      uncertain: frame.freq === null && frame.db > MIN_DB,
    });
  }

  function neutralIndicator(text: string): void {
    const indicator = el('liveIndicator');
    indicator.textContent = text;
    indicator.className = 'live-indicator none';
  }

  function recordingPosition(): number {
    if (!isRecording || !audioContext) return graphTime;
    return Math.min(
      duration,
      Math.max(recordingOrigin, recordingOrigin + outputTime(audioContext) - recordingStart),
    );
  }

  function stopRecording(): void {
    el('statusBar').classList.remove('countdown');
    neutralIndicator('Нет сигнала');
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
        .finish(recordingPosition())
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
    // finish() уже вызвал MediaRecorder.stop(). Последние данные придут асинхронно.
    releaseMic();
    stopReference();
    lockControls(false);
    isRecording = false;
    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
    queueMicrotask(onIdle);
  }

  function evaluate(): void {
    if (!chant) return;
    const evaluation = evaluateSigns(
      allSigns(chant),
      events,
      refFrames,
      userFrames,
      part.start,
      part.end,
    );
    const { alignment, results } = evaluation;
    const counts = renderResults(chant, evaluation);
    closeSettingsSheet();
    el('app').inert = true;
    resultsBox.hidden = false;
    resultsScrim.hidden = false;
    resultsBox.scrollTop = 0;
    el('resultsClose').focus({ preventScroll: true });

    results.forEach((r) => {
      const cell = document.getElementById(`sign-${r.globalIdx}`);
      if (cell) {
        cell.classList.remove('current', 'done');
        cell.classList.add(r.cls);
      }
    });

    if (alignment === 'no-path') {
      setStatus('Не удалось сопоставить запись с эталоном. Повторите упражнение.', 'info');
      return;
    }
    setStatus(counts, 'info');
  }

  function collectFrames(
    input: Microphone,
    startTime: number,
    origin: number,
    continuing: boolean,
  ): void {
    const take = capture;
    if (!take) throw new Error('Не удалось начать запись');
    if (!continuing) {
      userFrames = [];
      lastSampleSlot = -1;
    }
    recordingTracker = new PitchTracker();
    graphBounds = undefined;
    const ctx = ensureAudioContext();
    const buf = new Float32Array(input.analyser.fftSize);
    const signs = chant ? allSigns(chant) : [];
    recordingOrigin = origin;
    recordingStart = startTime;
    neutralIndicator('Слушаю…');
    const tick = () => {
      if (!isRecording || mic !== input) return;
      if (input.track.readyState !== 'live') return onMicEnded();
      const readT = origin + outputTime(ctx) - startTime;
      if (readT < origin) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      const t = readT - take.halfWindow;
      const measured = t >= origin ? positionAt(events, t) : null;
      const slot = measured ? frameSlot(t, measured) : -1;
      if (slot > lastSampleSlot) {
        input.analyser.getFloatTimeDomainData(buf);
        const sampledAt = performance.now();
        const db = getLevelDbFS(buf);
        const res = autoCorrelate(buf, ctx.sampleRate);
        take.raw(t, res, db, MIN_DB, sampledAt);
        // The tracker emits the previous slot. Its last slot is flushed on pause/stop.
        appendPitchFrame(recordingTracker?.update(res, db, t, MIN_DB) ?? null);
        lastSampleSlot = slot;
      }
      const cur = positionAt(events, readT);
      showPosition(readT, cur);
      const frame = userFrames.at(-1);
      const target = frame && positionAt(events, frame.t);
      if (
        !frame ||
        frame.segmentStart !== origin ||
        readT - frame.t >= 0.2 ||
        !target ||
        target !== cur
      ) {
        neutralIndicator('Слушаю…');
        setStatus('Поём!', 'info');
      } else if (frame.midi !== null) {
        const ind = el('liveIndicator');
        const errCents = 100 * (frame.midi - target.midi);
        const d = describePitch(errCents);
        ind.textContent = d.word;
        ind.className = `live-indicator ${d.cls}`;
        if (signs[target.index]?.reading?.status === 'context_review') {
          ind.className = 'live-indicator none';
          setStatus('Спорное чтение · сравнение с учебным вариантом без оценки', 'info');
        } else if (d.cls === 'good') {
          setStatus('✓ Ровно', 'good');
        } else if (errCents > 0) {
          setStatus('↑ Выше', 'bad');
        } else {
          setStatus('↓ Ниже', 'bad');
        }
      } else {
        const quiet = !frame.uncertain;
        neutralIndicator(quiet ? 'Слишком тихо' : 'Неясная высота');
        setStatus(
          quiet
            ? 'Микрофон даёт слишком тихий сигнал. Если продолжаете петь, попробуйте наушники.'
            : 'Не удаётся уверенно определить высоту звука.',
          'info',
        );
      }
      if (t >= duration) {
        stopRecording();
        evaluate();
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };
    isRecording = true;
    rafId = requestAnimationFrame(tick);
  }

  async function loadChant(): Promise<void> {
    const request = ++chantLoad;
    const slug = pieceSelect.value;
    stopReference();
    partSelect.replaceChildren();
    neighbours.checked = false;
    chant = null;
    userFrames = [];
    graphTime = 0;
    buildRefFrames();
    duration = 0;
    el('scoreError').hidden = true;
    el('scoreDisplay').hidden = false;
    setStatus('', '');
    renderScore();
    drawGraph();
    closeResults();
    el('targetRange').textContent = '';
    el('graphRange').textContent = '';
    el('chantTitle').textContent = '';
    el('singTitle').textContent = 'Загрузка песнопения…';
    lockControls(false);
    try {
      pianoBuffer = await loadPiano(ensureAudioContext());
      if (!knowledge) {
        const kr = await fetch('./znamenny/knowledge.json');
        if (kr.ok) knowledge = (await kr.json()) as Knowledge;
      }
      if (request !== chantLoad) return;
      applyUtRegister();
      const res = await fetch(`./znamenny/${slug}.json`);
      if (!res.ok) throw new Error('Не удалось открыть песнопение');
      const data = (await res.json()) as Chant;
      if (request !== chantLoad) return;
      if (data.id !== slug) throw new Error('Загружены данные другого песнопения');
      try {
        await prepareNotation(allSigns(data));
      } catch (error) {
        if (request !== chantLoad) return;
        el('singTitle').textContent = data.title;
        el('scoreDisplay').hidden = true;
        el('scoreErrorText').textContent =
          error instanceof Error ? error.message : 'Не удалось показать крюки.';
        el('scoreError').hidden = false;
        return;
      }
      if (request !== chantLoad) return;
      chant = data;
      populateParts(partSelect, chant);
      selectPart();
    } catch (error) {
      if (request !== chantLoad) return;
      el('singTitle').textContent = 'Песнопение не загружено';
      throw error;
    }
  }

  function selectPart(): void {
    if (!chant) return;
    part = selectedPart(chant, partSelect.value, neighbours.checked);
    userFrames = [];
    currentSignIndex = -1;
    graphTime = 0;
    closeResults();
    renderScore();
    el('scoreDisplay').scrollLeft = 0;
    buildRefFrames();
    const hz = events.map((e) => Math.round(midiToFreq(e.midi)));
    el('targetRange').textContent = events.length
      ? `Эталон ${Math.min(...hz)}–${Math.max(...hz)} Гц`
      : 'Нет звуков';
    const seconds = duration.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    el('chantTitle').textContent = [chant.tradition, `${seconds} с`].filter(Boolean).join(' · ');
    el('singTitle').textContent = chant.title;
    drawGraph();
    lockControls(false);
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

  function resetScore(): void {
    document.querySelectorAll<HTMLElement>('.sign-cell').forEach((c) => {
      c.classList.remove('done', 'good', 'bad', 'unknown');
    });
    highlightSign(-1);
  }

  function startCapture(input: Microphone): void {
    closeResults();
    resetScore();
    recordings.pause();
    captureGeneration++;
    capture = new SingingCapture(input.stream, {
      title: [chant?.title ?? pieceSelect.value, partSelect.value === 'all' ? '' : rangeLabel(part)]
        .filter(Boolean)
        .join(' · '),
      piece: pieceSelect.value,
      sampleRate: ensureAudioContext().sampleRate,
      fftSize: input.analyser.fftSize,
      tempo: Number(tempoSlider.value),
      transpose,
      reference: events,
      referenceVolume: Number(refVolume.value),
      trackSettings: input.track.getSettings(),
      microphoneMode: micMode.value,
    });
  }

  async function begin(continuing = false): Promise<void> {
    if (!chant || pending || isRecording || isPlaying || paused !== continuing) return;
    chantReading.open = false;
    const generation = lifecycle;
    pending = true;
    lockControls(true);
    try {
      if (!continuing) {
        await setupMic(generation);
        if (generation !== lifecycle) return;
      }
      await ensureAudioContext().resume();
      if (!(await countIn(generation))) return;
      if (mic?.track.readyState !== 'live') return onMicEnded();
      pending = false;
      paused = false;
      if (continuing) capture?.resume();
      else startCapture(mic);
      const origin = continuing ? graphTime : 0;
      const start = playReference(true, origin);
      el('recordingStatus').textContent = capture?.audioError
        ? `${capture.audioError}. Сохраню диагностику без аудио.`
        : '● Идёт запись микрофона — даже если линия пропадает.';
      setStatus('Поём!', 'info');
      el('pitchCanvas').scrollIntoView({ block: 'nearest' });
      collectFrames(mic, start, origin, continuing);
    } catch (error) {
      if (generation !== lifecycle) return;
      stopRecording();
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
    if (resultsBox.hidden) return;
    resultsBox.hidden = true;
    resultsScrim.hidden = true;
    el('app').inert = false;
    el('btnStart').focus({ preventScroll: true });
  }

  function leave(): void {
    recordings.pause();
    const listening = isPlaying && !isRecording;
    stopRecording();
    if (listening) {
      highlightSign(-1);
      graphTime = 0;
      setStatus('', '');
    }
    closeResults();
    closeSettingsSheet();
  }

  function enter(): void {
    if (chant) el('singTitle').textContent = chant.title;
    if (chant) drawGraph();
  }

  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave();
  });

  // ===== События =====
  function applyUtRegister(): void {
    const high = utRegister.value === 'high';
    transpose = utTranspose(knowledge?.scale, high);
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
    capture?.changeVolume(Number(value), recordingPosition());
    if (referenceGain && audioContext) {
      referenceGain.gain.setTargetAtTime(Number(value) / 100, audioContext.currentTime, 0.01);
    }
  });

  micMode.addEventListener('change', () => {
    if (pending || mic) stopRecording();
    try {
      localStorage.setItem('znamenny.micMode', micMode.value);
    } catch {
      /* Recording remains available when storage is disabled. */
    }
    setStatus('Режим микрофона изменён.', 'info');
  });

  partSelect.addEventListener('change', () => {
    neighbours.checked = false;
    selectPart();
  });
  neighbours.addEventListener('change', selectPart);
  el('wholeChant').addEventListener('click', () => {
    partSelect.value = 'all';
    neighbours.checked = false;
    selectPart();
    partSelect.focus({ preventScroll: true });
  });
  el('btnListen').addEventListener('click', () => void listen());
  el('btnStart').addEventListener('click', () => void begin());
  el('btnRepeat').addEventListener('click', closeResults);
  el('btnPause').addEventListener('click', () => {
    if (pending) return;
    if (paused) return void begin(true);
    if (!isRecording) return;
    const position = recordingPosition();
    appendPitchFrame(recordingTracker?.flush() ?? null);
    recordingTracker = null;
    isRecording = false;
    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
    stopReference();
    capture?.pause(position);
    neutralIndicator('Пауза');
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
  function reloadChant(): void {
    void loadChant().catch((e: unknown) =>
      setStatus(e instanceof Error ? e.message : String(e), 'bad'),
    );
  }
  el('retryScore').addEventListener('click', reloadChant);
  pieceSelect.addEventListener('change', () => {
    try {
      localStorage.setItem('znamenny.piece', pieceSelect.value);
    } catch {
      /* Selection remains available without persistent storage. */
    }
    reloadChant();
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
    busy: () => pending || paused || isPlaying || isRecording || savingRecordings > 0,
    loadChant,
    leave,
    enter,
  };
}
