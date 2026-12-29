import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __streams: MediaStream[];
  }
}

export async function watchMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__streams = [];
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      window.__streams.push(stream);
      return stream;
    };
  });
}

export function trackStates(page: Page): Promise<MediaStreamTrackState[]> {
  return page.evaluate(() =>
    window.__streams.flatMap((stream) => stream.getTracks().map((track) => track.readyState)),
  );
}
