// Тесты DTW для знаменного тренажёра.
// Запуск: deno run --allow-read --allow-write tests/dtw_test.mjs
import { readFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) throw new Error("no <script> in index.html");
const script = m[1];

function pick(name) {
  const start = script.indexOf("function " + name + "(");
  if (start < 0) throw new Error("function " + name + " not found");
  const braceStart = script.indexOf("{", start);
  let depth = 0, i = braceStart;
  for (; i < script.length; i++) {
    if (script[i] === "{") depth++;
    else if (script[i] === "}") { depth--; if (depth === 0) break; }
  }
  return script.slice(start, i + 1);
}

const src = [
  pick("dtwDistance"),
  pick("dtwAlign"),
].join("\n") + `
const CENTS_THRESHOLD = 50, DTW_WINDOW_SEC = 0.5, MAX_DTW_RUN = 2;
export { dtwDistance, dtwAlign };
`;

const { dtwAlign } = await import("data:text/javascript," + encodeURIComponent(src));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("FAIL  " + name + (detail ? " — " + detail : "")); }
}

const ref = [];
const user = [];
const hop = 0.025;

// Эталон: 8 нот по 0.8с
{
  const notes = [65, 62, 64, 65, 67, 65, 62, 64];
  let t = 0;
  for (const mm of notes) {
    for (let k = 0; k < Math.round(0.8 / hop); k++) ref.push({ t: t + k * hop, midi: mm, isPause: false });
    t += 0.8;
  }
}

// Тест 1: пользователь с 4с паузой после н1 — пауза не должна растянуть эталонную ноту
{
  let t = 0;
  for (let k = 0; k < Math.round(0.8 / hop); k++) user.push({ t: t + k * hop, midi: 65, isPause: false });
  t += 0.8;
  for (let k = 0; k < Math.round(4 / hop); k++) user.push({ t: t + k * hop, midi: null, isPause: true });
  t += 4;
  const rest = [62, 64, 65, 67, 65, 62, 64];
  for (const mm of rest) {
    for (let k = 0; k < Math.round(0.8 / hop); k++) user.push({ t: t + k * hop, midi: mm, isPause: false });
    t += 0.8;
  }
}

const path = dtwAlign(user, ref);
check("DTW охватывает обе записи целиком", path[0]?.[0] === 1 && path[0]?.[1] === 1 &&
  path.at(-1)?.[0] === user.length && path.at(-1)?.[1] === ref.length);

let maxHorizRun = 0, run = 0;
for (let k = 1; k < path.length; k++) {
  const [pi, pj] = path[k - 1], [ci, cj] = path[k];
  if (ci === pi) { run++; if (run > maxHorizRun) maxHorizRun = run; }
  else run = 0;
}
check(
  "горизонтальный run ≤ 2 (получено " + maxHorizRun + ")",
  maxHorizRun <= 2,
  "пауза растянула эталонную ноту — лимит MAX_DTW_RUN не работает"
);

// Тест 2: идеальное исполнение со сдвигом на 1с
{
  const user2 = ref.map(f => ({ t: f.t + 1.0, midi: f.midi, isPause: f.isPause }));
  const path2 = dtwAlign(user2, ref);
  let matched = 0, total = 0;
  for (let k = 1; k < path2.length; k++) {
    const [i, j] = path2[k];
    const u = user2[i - 1], r = ref[j - 1];
    if (!u.isPause && !r.isPause) { total++; if (Math.abs(u.midi - r.midi) < 0.1) matched++; }
  }
  check(
    "DTW совмещает сдвиг на 1с (" + matched + "/" + total + ")",
    total > 0 && matched / total > 0.95,
    "окно W слишком жёсткое или backtracking сломан"
  );
}

// Тест 3: пустые входы
check("dtwAlign([], ref) → []", dtwAlign([], ref).length === 0);
check("dtwAlign(user, []) → []", dtwAlign(user, []).length === 0);

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed > 0) process.exitCode = 1;
