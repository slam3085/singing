export interface RecordingInfo {
  id: string;
  title: string;
  createdAt: number;
  durationMs: number;
  audioBytes: number;
  mimeType: string;
}

export interface SavedRecording {
  info: RecordingInfo;
  audio: Blob | null;
  diagnostics: Blob;
}

let database: Promise<IDBDatabase> | null = null;
function openDatabase(): Promise<IDBDatabase> {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('znamenny.recordings', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('takes', { keyPath: 'id' });
        request.result.createObjectStore('payloads');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          database = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Хранилище занято другой вкладкой'));
    }).catch((error: unknown) => {
      database = null;
      throw error;
    });
  }
  return database;
}

function completed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Сохранение прервано'));
    tx.onerror = () => reject(tx.error ?? new Error('Ошибка хранилища'));
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveRecording(take: SavedRecording): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(['takes', 'payloads'], 'readwrite');
  const done = completed(tx);
  tx.objectStore('takes').put(take.info);
  tx.objectStore('payloads').put(
    { audio: take.audio, diagnostics: take.diagnostics },
    take.info.id,
  );
  await done;
}

export async function listRecordings(): Promise<RecordingInfo[]> {
  const db = await openDatabase();
  const items = (await result(
    db.transaction('takes').objectStore('takes').getAll(),
  )) as RecordingInfo[];
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function readRecording(id: string): Promise<SavedRecording> {
  const db = await openDatabase();
  const tx = db.transaction(['takes', 'payloads']);
  const [info, payload] = await Promise.all([
    result(tx.objectStore('takes').get(id)) as Promise<RecordingInfo | undefined>,
    result(tx.objectStore('payloads').get(id)) as Promise<
      Pick<SavedRecording, 'audio' | 'diagnostics'> | undefined
    >,
  ]);
  if (!info || !payload) throw new Error('Запись не найдена');
  return { info, ...payload };
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(['takes', 'payloads'], 'readwrite');
  const done = completed(tx);
  tx.objectStore('takes').delete(id);
  tx.objectStore('payloads').delete(id);
  await done;
}
