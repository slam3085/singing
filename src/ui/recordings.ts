import {
  deleteRecording,
  listRecordings,
  readRecording,
  type SavedRecording,
  saveRecording,
} from '../recordings/store';
import { el } from './dom';

export function createRecordingArchive() {
  const list = el('recordingsList');
  const status = el('recordingsStorageStatus');
  const selected = el('recordingSelected');
  const player = el<HTMLAudioElement>('recordingPlayer');
  const audioLink = el<HTMLAnchorElement>('recordingDownload');
  const jsonLink = el<HTMLAnchorElement>('recordingDiagnostics');
  const remove = el<HTMLButtonElement>('recordingDelete');
  const temporary = new Map<string, SavedRecording>();
  let selectedId: string | null = null;
  let requestId = 0;
  let urls: string[] = [];

  function clearSelection(): void {
    player.pause();
    player.removeAttribute('src');
    player.load();
    for (const url of urls) URL.revokeObjectURL(url);
    urls = [];
    selectedId = null;
    selected.hidden = true;
    audioLink.removeAttribute('href');
    jsonLink.removeAttribute('href');
  }

  async function open(id: string): Promise<void> {
    const token = ++requestId;
    try {
      const take = temporary.get(id) ?? (await readRecording(id));
      if (token !== requestId) return;
      clearSelection();
      selectedId = id;
      const filename = `znamenny-${new Date(take.info.createdAt).toISOString().replaceAll(':', '-')}-${id.slice(0, 8)}`;
      el('recordingSelectedTitle').textContent = take.info.title;
      if (take.audio) {
        const url = URL.createObjectURL(take.audio);
        urls.push(url);
        player.src = url;
        audioLink.href = url;
        const type = take.audio.type;
        const extension = type.includes('mp4')
          ? 'm4a'
          : type.includes('ogg')
            ? 'ogg'
            : type.includes('webm')
              ? 'webm'
              : 'audio';
        audioLink.download = `${filename}.${extension}`;
      }
      player.hidden = !take.audio;
      audioLink.hidden = !take.audio;
      const jsonUrl = URL.createObjectURL(take.diagnostics);
      urls.push(jsonUrl);
      jsonLink.href = jsonUrl;
      jsonLink.download = `${filename}.json`;
      selected.hidden = false;
    } catch {
      status.textContent = 'Не удалось открыть запись. Попробуйте ещё раз.';
    }
  }

  async function refresh(): Promise<void> {
    let saved: Awaited<ReturnType<typeof listRecordings>> = [];
    try {
      saved = await listRecordings();
    } catch {
      status.textContent =
        'Хранилище недоступно. Новые записи можно будет скачать до закрытия страницы.';
    }
    const takes = [
      ...saved.filter((take) => !temporary.has(take.id)),
      ...[...temporary.values()].map((take) => take.info),
    ].sort((a, b) => b.createdAt - a.createdAt);
    list.replaceChildren();
    if (!takes.length) {
      list.textContent = 'Записей пока нет.';
      return;
    }
    for (const take of takes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'recording-entry';
      button.dataset.recordingId = take.id;
      const duration = Math.round(take.durationMs / 1000);
      button.textContent = `${new Date(take.createdAt).toLocaleString('ru-RU')} · ${take.title} · ${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}${temporary.has(take.id) ? ' · не сохранена' : ''}${!take.audioBytes ? ' · только диагностика' : ''}`;
      button.addEventListener('click', () => void open(take.id));
      list.append(button);
    }
  }

  remove.addEventListener('click', () => {
    const id = selectedId;
    if (!id) return;
    remove.disabled = true;
    void (async () => {
      try {
        if (temporary.has(id)) temporary.delete(id);
        else await deleteRecording(id);
        ++requestId;
        clearSelection();
        await refresh();
      } catch {
        status.textContent = 'Не удалось удалить запись.';
      } finally {
        remove.disabled = false;
      }
    })();
  });

  void refresh();
  return {
    pause: () => player.pause(),
    async add(take: SavedRecording): Promise<void> {
      try {
        await saveRecording(take);
      } catch {
        temporary.set(take.info.id, take);
        status.textContent =
          'Не удалось сохранить запись на устройстве. Скачайте аудио и диагностику до закрытия страницы.';
      }
      await refresh();
    },
  };
}
