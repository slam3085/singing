import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync('index.html', 'utf8');
const css = readFileSync('src/style.css', 'utf8');
const cardsCss = readFileSync('src/cards.css', 'utf8');
const sw = readFileSync('src/sw.ts', 'utf8');
const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
  name: string;
  short_name: string;
  display: string;
  theme_color: string;
  background_color: string;
  icons: { sizes: string; src: string }[];
};
const mainTs = readFileSync('src/main.ts', 'utf8');
const singTs = readFileSync('src/ui/sing.ts', 'utf8');
const cardsTs = readFileSync('src/ui/cards.ts', 'utf8');

describe('app shell and mobile styles', () => {
  it('head references PWA assets and Vite module entry', () => {
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('apple-mobile-web-app-capable');
    expect(html).toContain('theme-color');
    expect(html).toContain('type="module" src="/src/main.ts"');
  });

  it('opens directly on singing with exactly two nav tabs', () => {
    expect(html).not.toContain('id="home"');
    expect(html).toMatch(/id="singTab"[^>]*data-nav="sing"/);
    expect(html).toMatch(/id="cardsTab"[^>]*data-nav="cards"/);
    expect(html).not.toMatch(/data-nav="home"/);
    expect(html).toContain('id="singHeader"');
  });

  it('has mobile media query, 44px targets, snap scrolling and safe areas', () => {
    expect(css).toContain('@media (max-width: 768px)');
    const media = css.slice(css.indexOf('@media (max-width: 768px)'));
    expect(media).toContain('min-height: 44px');
    expect(media).toContain('height: 120px');
    expect(media).toContain('font-size: 16px');
    expect(css).toContain('scroll-snap-type: x mandatory');
    expect(css).toContain('scroll-snap-align: center');
    expect(css).toContain('env(safe-area-inset-top)');
    expect(media).toMatch(/\.bottom-nav\s*\{[^}]*position:\s*fixed/);
  });

  it('desktop nav stays inline and bottom nav exists on mobile', () => {
    const desktop = css.slice(0, css.indexOf('@media (max-width: 768px)'));
    expect(desktop).toMatch(/\.bottom-nav\s*\{[^}]*display:\s*flex/);
    expect(desktop).not.toMatch(/\.bottom-nav\s*\{[^}]*position:\s*fixed/);
    expect(html).toContain('class="bottom-nav"');
  });

  it('uses two rows and a live pitch indicator without cents glyph', () => {
    expect(singTs).toContain('updateScoreRows(i)');
    expect(css).toContain('grid-template-columns: repeat(5, minmax(0, 1fr))');
    expect(html).toContain('id="liveIndicator"');
    expect(singTs).toContain('describePitch(');
    expect(singTs).not.toMatch(/¢/);
  });

  it('keeps advanced controls in the settings sheet', () => {
    const sheetStart = html.indexOf('id="settingsSheet"');
    const sheetEnd = html.indexOf('id="resultsScrim"');
    expect(sheetStart).toBeGreaterThan(0);
    expect(sheetEnd).toBeGreaterThan(sheetStart);
    const sheet = html.slice(sheetStart, sheetEnd);
    for (const id of ['piece', 'refVolume', 'articulation']) {
      expect(sheet).toContain(`id="${id}"`);
    }
    expect(html).toMatch(/id="settingsSheet"[^>]*hidden/);
    for (const id of ['calibrationBox', 'btnCalibrate', 'transpose', 'autoPitch']) {
      expect(html).not.toContain(`id="${id}"`);
    }
    const piece = html.match(/<select id="piece">([\s\S]*?)<\/select>/)![1]!;
    expect(piece.match(/<option /g)).toHaveLength(6);
    expect(piece).toContain('value="lestvitsa"');
    expect(piece).toContain('value="photo-exercise"');
    expect(piece).toContain('value="lesson6-exercise"');
    expect(piece).toContain('value="lesson7-exercise"');
    expect(piece).toContain('value="page34-exercise"');
    expect(piece).toContain('value="lomka-exercise"');
    expect(sheet).toContain('id="utRegister"');
    expect(sheet).toContain('value="low"');
    expect(sheet).toContain('value="high"');
    expect(sheet).toContain('си-бемоль большой октавы (116,5 Гц)');
    expect(html).not.toContain('id="synthToggle"');
    expect(html).not.toMatch(/data-synth="organ"/);
    expect(html).not.toContain('id="part"');
  });

  it('cards expose three tasks, 2x2 mobile grades and hidden mobile task select', () => {
    expect(html).toContain('id="taskChips"');
    expect(html).not.toContain('data-task="voice"');
    expect(html).not.toContain('data-task="tune"');
    expect(html).not.toContain('data-task="ear"');
    expect(html).not.toContain('<option value="ear">');
    for (const task of ['name', 'mark', 'book']) {
      expect(html).toMatch(new RegExp(`data-task="${task}"`));
    }
    expect(cardsCss).toMatch(/#grades\s*\{[^}]*grid-template-columns:\s*repeat\(2/);
    expect(cardsCss).toMatch(/#taskChips button\.on/);
    expect(cardsCss).toMatch(/#task\s*\{[^}]*display:\s*none/);
  });

  it('cards run from typed modules with lesson audio and progress storage', () => {
    expect(cardsTs).toContain('znamenny.cards.v1');
    expect(cardsTs).toContain('play(sequence)');
    expect(cardsTs).toContain('document.fonts.load');
  });
});

describe('PWA assets and service worker', () => {
  it('manifest has required fields and icon sizes', () => {
    expect(manifest.name).toBe('Знаменный тренажер');
    expect(manifest.short_name).toBe('Знаменный');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512')).toBe(true);
    expect(manifest.theme_color).toBe('#963321');
    expect(manifest.background_color).toBe('#f8f6ed');
  });

  it('registers the service worker only in production build', () => {
    expect(mainTs).toContain('navigator.serviceWorker.register');
    expect(mainTs).toContain('import.meta.env.PROD');
    expect(mainTs).toContain('isSecureContext');
  });

  it('caches static shell and has a safe offline fallback', () => {
    expect(sw).toContain('caches.open');
    expect(sw).toContain("addEventListener('install'");
    expect(sw).toContain("addEventListener('fetch'");
    expect(sw).toContain('cache.addAll(STATIC)');
    expect(sw).toContain('if (!staticUrls.has(url.href)) return');
    expect(sw).toContain("url.pathname += 'index.html'");
    expect(sw).toContain('cache.match(navigate ? url : request, { ignoreVary: true })');
    expect(sw).not.toContain('cache.put(');
    expect(sw).toContain('status: 503');
    expect(sw).not.toContain('app/cards.mjs');
    expect(sw).not.toContain('/src/main.ts');
  });

  it('lists only existing static files', () => {
    for (const icon of ['icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png']) {
      expect(existsSync(icon)).toBe(true);
    }
  });
});
