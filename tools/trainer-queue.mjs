// The plan is editable Markdown. Only recorded decisions change a task's state.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const dir = fileURLToPath(new URL('../docs/trainer/', import.meta.url));
const history = join(dir, 'history.jsonl');
const lock = join(dir, '.queue-lock');
const headings = ['Результат и файлы', 'Проверки и фактические результаты', 'Как повторить приёмку', 'Ограничения и прежние правки'];
const commands = {
  start:   { from: ['ready', 'returned'], to: 'working' },
  submit:  { from: ['working'], to: 'review' },
  accept:  { from: ['review'], to: 'accepted', reason: true },
  return:  { from: ['review'], to: 'returned', reason: true },
  block:   { from: ['working', 'review', 'ready', 'returned'], to: 'blocked', reason: true },
  unblock: { from: ['blocked'], to: 'ready', reason: true },
};
const labels = {
  ready: 'готова', returned: 'на доработку', working: 'в работе',
  review: 'на приёмке', accepted: 'принята', blocked: 'ждёт данных',
};
const usage = 'node tools/trainer-queue.mjs [list | show ID | start ID | submit ID | accept/return/block/unblock ID "основание"]';
const read = (file) => readFileSync(file, 'utf8');
const report = (task) => `reports/${task.id}-${task.attempt}.md`;
const ensure = (ok, message) => { if (!ok) throw new Error(message); };

function readBoard() {
  const tasks = new Map();
  for (const section of read(join(dir, 'plan.md')).split(/^## /m).slice(1)) {
    const [, id, title] = /^(T\d+)\. (.+)$/m.exec(section) ?? [];
    const deps = /^Зависимости — (.+)$/m.exec(section)?.[1];
    const gate = /^Ждёт — (.+)$/m.exec(section)?.[1];
    ensure(id && !tasks.has(id) && deps, `Проверьте заголовок и зависимости: ${section.split('\n')[0]}`);
    tasks.set(id, {
      id, title, section: section.trim(), deps: deps === 'нет' ? [] : deps.split(', '),
      state: gate ? 'blocked' : 'ready', note: gate, attempt: 0,
    });
  }
  ensure(tasks.size, 'В плане нет задач');
  const checked = new Set();
  function visit(id, path = []) {
    if (checked.has(id)) return;
    ensure(tasks.has(id), `В плане нет ${id}`);
    ensure(!path.includes(id), `Цикл зависимостей: ${[...path, id].join(' → ')}`);
    for (const dep of tasks.get(id).deps) visit(dep, [...path, id]);
    checked.add(id);
  }
  for (const id of tasks.keys()) visit(id);
  if (existsSync(history)) {
    for (const line of read(history).split('\n').filter(Boolean)) {
      const { id, action, note } = JSON.parse(line);
      const task = tasks.get(id);
      ensure(task && Object.hasOwn(commands, action) && commands[action].from.includes(task.state),
        `Неверный переход в журнале: ${id} ${action}`);
      task.state = commands[action].to;
      if (action === 'start') task.attempt++;
      if (note) task.note = note;
    }
  }
  return [...tasks.values()].map((task) => ({
    ...task, waiting: task.deps.filter((id) => tasks.get(id).state !== 'accepted'),
  }));
}

function checkReport(task) {
  const body = read(join(dir, report(task)));
  const parts = body.split(/^## /m).slice(1);
  for (const heading of headings) {
    const part = parts.find((p) => p.startsWith(`${heading}\n`));
    const text = part?.slice(heading.length).trim();
    ensure(text && text !== '…', `Заполните «${heading}» в ${report(task)}`);
  }
}

function run(action, requested, note) {
  const tasks = readBoard();
  const active = tasks.find((t) => ['working', 'review'].includes(t.state));
  const next = tasks.find((t) => !t.waiting.length && ['ready', 'returned'].includes(t.state));
  if (action === 'list') {
    for (const task of tasks) {
      const wait = task.waiting.length ? ` после ${task.waiting.join(', ')}` : '';
      console.log(`${task.id}  ${(labels[task.state] + wait).padEnd(27)} ${task.title}`);
    }
    console.log(active ? `Сейчас ${active.id} · ${labels[active.state]} · docs/trainer/${report(active)}`
      : next ? `Следующая — ${next.id}` : 'Нет доступных задач');
    return;
  }
  const task = requested === 'next' ? next : tasks.find((t) => t.id === requested);
  ensure(task && (requested !== 'next' || ['show', 'start'].includes(action)), usage);
  if (action === 'show') {
    console.log(task.section);
    console.log(`\n${labels[task.state]}`, task.waiting.length ? `· ожидает ${task.waiting.join(', ')}` : '');
    if (task.note) console.log(task.note);
    if (task.attempt) console.log('Отчёт · docs/trainer/' + report(task));
    return;
  }
  const rule = commands[action];
  ensure(rule.from.includes(task.state), `${task.id} · ${labels[task.state]} · ${action} недоступно`);
  ensure(rule.reason ? note : !note, rule.reason ? 'Запишите основание решения' : usage);
  const event = { at: new Date().toISOString(), id: task.id, action, note: note || undefined };
  if (action === 'start') {
    ensure(!active, `Сначала завершите ${active?.id} · ${labels[active?.state]}`);
    ensure(!task.waiting.length, `Сначала принять ${task.waiting.join(', ')}`);
    event.base = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    task.attempt++;
    mkdirSync(join(dir, 'reports'), { recursive: true });
    const body = [`# ${task.id} · попытка ${task.attempt} · база ${event.base}`,
      ...headings.map((h) => `## ${h}\n\n…`)].join('\n\n');
    writeFileSync(join(dir, report(task)), body + '\n', { flag: 'wx' });
    console.log(task.section);
    if (task.note) console.log(task.note);
  }
  if (action === 'submit' || action === 'accept') checkReport(task);
  appendFileSync(history, JSON.stringify(event) + '\n');
  console.log(`${task.id} · ${labels[rule.to]}`);
  if (task.attempt) console.log('Отчёт · docs/trainer/' + report(task));
}

const [action = 'list', id, ...words] = process.argv.slice(2);
try {
  if (['list', 'show'].includes(action)) run(action, id);
  else if (Object.hasOwn(commands, action)) {
    mkdirSync(lock);
    try { run(action, id, words.join(' ').trim()); }
    finally { rmdirSync(lock); }
  } else throw new Error(usage);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
