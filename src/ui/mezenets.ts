import fontUrl from '../../assets/Mezenets-Regular.ttf';

let ready: Promise<void> | undefined;

async function registerFont(): Promise<void> {
  // A failed CSS FontFace stays in the error state. Each retry needs a new face.
  const response = await fetch(fontUrl, { cache: 'no-cache' });
  if (!response.ok) throw new Error(response.statusText);
  const face = new FontFace('Mezenets', await response.arrayBuffer());
  document.fonts.add(await face.load());
}

export function loadMezenets(): Promise<void> {
  ready ??= registerFont().catch(() => {
    ready = undefined;
    throw new Error('Не удалось загрузить шрифт Mezenets для крюков.');
  });
  return ready;
}
