import { readFileSync } from "node:fs";

export function extractScript(html) {
  // Главный скрипт приложения — тот, где объявлен A4_FREQ.
  // (В index.html есть и служебные скрипты: чистые модули, SW-регистрация.)
  const start = html.indexOf('const A4_FREQ');
  if (start < 0) throw new Error("no main <script> (A4_FREQ) in index.html");
  const open = html.lastIndexOf('<script>', start);
  const close = html.indexOf('</script>', start);
  return html.slice(open + 8, close);
}

export { readFileSync };
