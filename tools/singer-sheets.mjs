// Эти функции работают и в автономных HTML-файлах, без модулей и сети.
function validateAnswer(row, quiet) {
  const { status, degrees, durations, note } = row;
  const positive = n => Number.isSafeInteger(n) && n > 0 && n <= 1000000;
  if (!positive(quiet)) throw Error('Укажите длину тихой целым положительным числом.');
  if (!['reading', 'variant', 'uncertain', 'unanswered'].includes(status) || typeof note !== 'string')
    throw Error('Неизвестный вид ответа или отсутствует поле пояснения.');
  if (!Array.isArray(degrees) || !degrees.every(n => positive(n) && n <= 12) ||
      !Array.isArray(durations) || !durations.every(positive))
    throw Error('Ступени от 1 до 12, длины целые и положительные. Разделяйте числа пробелами.');
  if (status === 'unanswered' && (degrees.length || durations.length || note))
    throw Error('Выберите вид ответа для заполненного номера.');
  if (status === 'uncertain') return;
  if (status === 'variant' && !note.trim()) throw Error('Поясните вариант традиции.');
  if (degrees.length !== durations.length || (status === 'reading' && !degrees.length))
    throw Error('Укажите ступень и длительность для каждого звука.');
}

export function compareReadings(key, sheet) {
  if (sheet.batch !== key.batch) throw Error('Ответы относятся к другому комплекту.');
  if (!Array.isArray(sheet.rows) || !Number.isFinite(Date.parse(sheet.saved)))
    throw Error('Нужен сохранённый бланк А с датой.');
  const scope = new Set(key.rows.map(r => r.id));
  const byId = new Map();
  for (const row of sheet.rows) {
    if (!scope.has(row.id) || byId.has(row.id)) throw Error(`Посторонний или повторный номер · ${row.id}`);
    byId.set(row.id, row);
  }
  const rows = key.rows.map(({ id, source, group, count, degrees, durations }) => {
    const answer = byId.get(id) ?? { id, status: 'unanswered', degrees: [], durations: [], note: '' };
    validateAnswer(answer, sheet.quiet);
    const comparable = ['reading', 'variant'].includes(answer.status) && answer.degrees.length > 0;
    const sameCount = comparable ? answer.degrees.length === count : null;
    // При разном числе звуков нельзя произвольно выбирать пары для сравнения.
    const match = {
      count: sameCount,
      degrees: sameCount ? degrees.every((d, i) => d === answer.degrees[i]) : null,
      durations: sameCount ? durations.every((d, i) => d * sheet.quiet === answer.durations[i] * key.quiet) : null,
    };
    return { id, source, group, expected: { count, degrees, durations }, answer, match };
  });
  return { batch: key.batch, saved: sheet.saved, compared: new Date().toISOString(), sources: key.sources,
    keyQuiet: key.quiet, answerQuiet: sheet.quiet, rows };
}

function download(data, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function fillSheet(batch) {
  const form = document.querySelector('form');
  const numbers = value => value.trim() ? value.trim().split(/\s+/).map(Number) : [];
  form.onsubmit = event => {
    event.preventDefault();
    const quiet = Number(form.elements.quiet.value);
    const rows = [];
    for (const card of form.querySelectorAll('article')) {
      const [degrees, durations, note] = card.querySelectorAll('input');
      const row = { id: card.id, status: card.querySelector('select').value,
        degrees: numbers(degrees.value), durations: numbers(durations.value), note: note.value.trim() };
      const message = card.querySelector('output');
      message.textContent = '';
      try {
        validateAnswer(row, quiet);
      } catch (error) {
        message.textContent = error.message;
        card.scrollIntoView({ block: 'center' });
        return;
      }
      rows.push(row);
    }
    download({ batch, saved: new Date().toISOString(), quiet, rows }, `answers-${batch}.json`);
  };
}

function showComparison(key) {
  const status = { reading: 'Чтение', variant: 'Вариант традиции', uncertain: 'Не уверен', unanswered: 'Без ответа' };
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const inKeyUnits = (duration, quiet) => {
    const units = duration * key.quiet;
    const divisor = gcd(units, quiet);
    return divisor === quiet ? String(units / quiet) : `${units / divisor}/${quiet / divisor}`;
  };
  const message = document.querySelector('#message');
  const button = document.querySelector('button');
  const picker = document.querySelector('input');
  picker.onchange = async () => {
    button.hidden = true;
    message.textContent = '';
    for (const el of document.querySelectorAll('article output')) el.textContent = '';
    const file = picker.files[0];
    if (!file) return;
    picker.disabled = true;
    try {
      const report = compareReadings(key, JSON.parse(await file.text()));
      for (const { id, answer, match } of report.rows) {
        const card = document.getElementById(id);
        const { degrees, durations, note } = answer;
        const outputs = card.querySelectorAll('output');
        outputs[0].textContent = [status[answer.status], note].filter(Boolean).join(' · ');
        const lengths = durations.map(d => inKeyUnits(d, report.answerQuiet));
        const values = [degrees.length || null, degrees.join(' → '), lengths.join(' + ')];
        Object.values(match).forEach((same, index) => {
          const out = outputs[index + 1];
          out.className = same === false ? 'difference' : '';
          const label = same === null ? 'без сравнения' : same ? 'совпало' : 'отличается';
          out.textContent = [values[index], label].filter(Boolean).join(' · ');
        });
      }
      message.textContent = `Бланк от ${new Date(report.saved).toLocaleString('ru')}. Тихая в ответе — ${report.answerQuiet} ед. Длины ниже приведены к мере ключа.`;
      button.onclick = () => download(report, `comparison-${key.batch}.json`);
      button.hidden = false;
    } catch (error) {
      message.textContent = error.message;
    } finally {
      picker.disabled = false;
    }
  };
}

const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');

function page(title, content, script) {
  return `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>${title}</title><style>
*{box-sizing:border-box}body{margin:0 auto;padding:18px;max-width:820px;background:#f6f3eb;color:#28231e;font:16px/1.45 system-ui}
h1,h2,p,figure{margin:0}h1{font: bold 1.8rem Georgia,serif}h2{font-size:1.08rem}p,output{margin-top:7px}
header,article{background:white;border:1px solid #d5cdbd;border-radius:10px;padding:18px;margin:0 0 16px;break-inside:avoid}
small{color:#67594b}strong,h1,.difference,form output{color:#922f1e}.difference{font-weight:bold}
section{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:10px 0}
figure{text-align:center;border-radius:6px;padding:6px;font-size:.88rem}figure:nth-child(2){outline:2px solid #922f1e}
img{display:block;width:100%;height:clamp(74px,18vw,140px);object-fit:contain;margin-bottom:4px}
label,output,b{display:block}input,select,button{padding:9px;border-radius:5px;font:inherit;border:1px solid #9a8b7b;max-width:100%}
input,select{width:100%;background:white;color:inherit}button{background:#5e241b;color:white;cursor:pointer}
output{overflow-wrap:anywhere}output:empty{display:none}#message{margin:10px 0}
@media(max-width:580px){body{padding:8px}article,header{padding:12px}section{gap:6px}section.fields{grid-template-columns:1fr}figure{padding:3px}}
@media print{body{background:white;font-size:11pt;padding:0}header,article{padding:10px;margin-bottom:8px}img{height:27mm}button,input[type=file]{display:none}}
</style><body>${content}<script>${validateAnswer}
${download}
${script}</script></body></html>`;
}

export function answerSheet(batch, prompts) {
  const cards = prompts.map(({ id, title, number, context }) => `<article id="${id}">
<h2>№${number} · ${escape(title)}</h2>
<section>${context.map(r => `<figure><img alt="№${r.number}" src="${r.image}">
<b>№${r.number} · ${escape(r.syllable)}</b>с. ${r.source.page} · фр. ${r.phrase.slice(1)}</figure>`).join('')}</section>
<section class="fields">
<label>Ответ<select><option value="unanswered">Без ответа</option><option value="reading">Чтение</option>
<option value="variant">Вариант традиции</option><option value="uncertain">Не уверен</option></select></label>
<label>Ступени<input autocomplete="off"></label><label>Длительности<input autocomplete="off"></label></section>
<label>Пояснение, традиция или источник<input autocomplete="off"></label><output role="alert"></output></article>`);
  return page('Самостоятельное чтение', `<form><header><small>Комплект ${batch} · А · ${cards.length} номеров</small>
<h1>Как вы прочтёте знамя в рамке?</h1>
<p>Прочитайте фрагмент с соседями. Запишите только выделенное знамя. Тире продолжает указанный слог. Фразы пронумерованы внутри каждого упражнения.</p>
<p>Выберите вид ответа. Впишите по порядку номера ступеней полной лествицы от 1 до 12 и длины звуков в тех же позициях. Разделяйте целые числа пробелами. Считайте длины в одной мере для всех номеров.</p>
<p>Для варианта укажите традицию или основание. При сомнении можно оставить только пояснение. Непросмотренные номера оставьте пустыми.</p>
<p><label>Сколько ваших единиц в тихой?<input name="quiet" type="number" min="1" max="1000000" required value="4"></label></p>
<p>Работайте без подсказок. В конце сохраните файл кнопкой внизу до закрытия страницы. Данные остаются у вас.</p></header>
${cards.join('\n')}<button>Сохранить ответы в JSON</button></form>`, `(${fillSheet})(${json(batch)});`);
}

export function keySheet(key) {
  const cards = key.rows.map(row => `<article id="${row.id}"><small>${row.group} · ${escape(row.source)}</small>
<h2>№${row.number} · ${escape(row.syllable)} · ${escape(row.title)}</h2>
<p><b>${escape(row.name)}</b>${escape(row.basis.replace(/\bs(\d+)\b/g, '№$1'))}. ${escape(row.movement)}. ${escape(row.rhythm)}.</p>
${[row.decision, ...row.warnings].filter(Boolean).map(s => `<p>${escape(s)}</p>`).join('')}
${row.question ? `<p><strong>${escape(row.question)}</strong></p>` : ''}
<output></output><section class="fields"><div>Звуков<b>${row.count}</b><output></output></div>
<div>Ступени<b>${row.degrees.join(' → ')}</b><output></output></div>
<div>Длины в ед. ключа<b>${row.durations.join(' + ')}</b><output></output></div></section></article>`);
  return page('Сверка чтения', `<header><small>Комплект ${key.batch} · Б · ${cards.length} номеров</small>
<h1>Чтение тренажёра и ответ певца</h1>
<p>Откройте сохранённый бланк А. Под каждой строкой ключа появится ответ. Отличие само по себе не доказывает ошибку. Вариант традиции рассматривайте отдельно.</p>
<p>Сравниваем число звуков, ступени по порядку и длину каждого звука относительно тихой (в ключе ${key.quiet} ед.). При разном числе звуков сопоставляем только количество. Сомнения и пропуски остаются без решения.</p>
<p>Помета задаёт верхний звук, «равно» повторяет фактическое окончание. Если нисходящая пара заканчивается на независимо заданном следующем звуке, понижаем её конец ещё на ступень. Перед «равно» это допущение требует разбора.</p>
<p>Сопоставьте пары №81–82 и 87–88 по фото с №38–39 и 47–48 урока 6. Для ритма сравните №81 и 84 по фото, №8 и 13, №10 и 54 урока 6. Контроль выбран заранее из чтений по правилам.</p>
<p>Вывод касается только отвеченного номера. Соседи, сходные знамёна и всё упражнение сохраняют прежний статус.</p>
<p><label>Ответы из этого комплекта<input type="file" accept=".json,application/json"></label></p>
<output id="message" role="status"></output><button hidden>Сохранить сравнение в JSON</button></header>
${cards.join('\n')}`, `${compareReadings}\n(${showComparison})(${json(key)});`);
}
