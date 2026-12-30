import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type Plugin, transformWithOxc } from 'vite';
import { defineConfig } from 'vitest/config';

// Files read by URL, outside Vite's import graph. Keep review inputs local.
const staticFiles = [
  'public/manifest.webmanifest',
  'public/piano-credits.txt',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'znamenny/knowledge.json',
  'znamenny/lestvitsa.json',
  'znamenny/photo-exercise.json',
  'znamenny/photo-exercise.svg',
  'znamenny/lesson6-exercise.json',
  'znamenny/lesson6-exercise.svg',
  'znamenny/lesson7-exercise.json',
  'znamenny/lesson7-exercise.svg',
  'znamenny/page34-exercise.json',
  'znamenny/page34-exercise.svg',
  'znamenny/lomka-exercise.json',
  'znamenny/lomka-exercise.svg',
  'znamenny/line-296.json',
  'znamenny/priidite.json',
  // Previously published examples and their local links.
  'znamenny/index.html',
  'znamenny/line-296.mid',
  'znamenny/line-296.wav',
  'znamenny/without-turn.mid',
  'znamenny/without-turn.wav',
  'znamenny/priidite.png',
  'znamenny/otche.json',
  'znamenny/otche.png',
  'tools/analysis/index.html',
  'tools/analysis/measurements.json',
];

function staticAssets(): Plugin {
  return {
    name: 'static-assets',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_, bundle) {
      const files = ['./'];
      const version = createHash('sha256');
      function include(name: string, content: string | Uint8Array) {
        files.push(`./${name}`);
        version.update(name).update('\0').update(content);
      }
      for (const name of Object.keys(bundle).sort()) {
        const asset = bundle[name]!;
        include(name, asset.type === 'chunk' ? asset.code : asset.source);
      }
      for (const path of staticFiles) {
        const fileName = path.replace(/^public\//, '');
        const source = readFileSync(path);
        this.emitFile({ type: 'asset', fileName, source });
        include(fileName, source);
      }
      const source = readFileSync('src/sw.ts', 'utf8');
      version.update(source);
      const compiled = await transformWithOxc(source.replace('export {};', ''), 'src/sw.ts', {
        target: 'es2022',
      });
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE=${JSON.stringify(`znamenny-${version.digest('hex').slice(0, 12)}`)},STATIC=${JSON.stringify(files)};\n${compiled.code}`,
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  appType: 'mpa',
  plugins: [staticAssets()],
  server: {
    port: 8080,
    host: '0.0.0.0',
    strictPort: true,
    ...(mode === 'https'
      ? { https: { cert: readFileSync('.certs/cert.pem'), key: readFileSync('.certs/key.pem') } }
      : {}),
  },
  preview: { port: 4173, host: '127.0.0.1', strictPort: true },
  build: { target: 'es2022', copyPublicDir: false },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));
