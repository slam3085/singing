import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { type Plugin, transformWithOxc } from 'vite';
import { defineConfig } from 'vitest/config';

function staticAssets(): Plugin {
  return {
    name: 'static-assets',
    apply: 'build',
    async generateBundle(_, bundle) {
      const files = [
        './',
        './index.html',
        './manifest.webmanifest',
        './icons/icon-192.png',
        './icons/icon-512.png',
        './icons/apple-touch-icon.png',
        ...Object.keys(bundle)
          .filter((file) => /\.(js|css|ttf|mp3)$/.test(file))
          .map((file) => `./${file}`),
        ...(await readdir('znamenny'))
          .filter((file) => /\.(json|png|svg|wav)$/.test(file))
          .map((file) => `./znamenny/${file}`),
      ];
      const version = createHash('sha256');
      for (const asset of Object.values(bundle)) {
        version.update(asset.type === 'chunk' ? asset.code : asset.source);
      }
      for (const file of files.filter((file) => existsSync(file) && file !== './')) {
        version.update(readFileSync(file));
      }
      version.update(readFileSync('public/manifest.webmanifest'));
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
    closeBundle() {
      for (const dir of ['znamenny', 'icons', 'data', 'tools/analysis']) {
        if (existsSync(dir)) cpSync(dir, `dist/${dir}`, { recursive: true });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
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
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));
