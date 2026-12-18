import {queue, schedule} from './cards-scheduler.mjs';
import {lessons, marks, exercise} from './card-lessons.mjs';
import {play, stop} from './card-audio.mjs';

const key = 'znamenny.cards.v1';
const labels = {again:'Снова', hard:'Трудно', good:'Хорошо', easy:'Легко'};
const progress = {};
const tasks = {
    name:'Как называется это знамя? По чему ты его узнал?',
    tune:'Сколько звуков нужно спеть? Покажи рукой движение мелодии.',
    voice:'Пропой «а» за два удара. Проверяется только высота, с допуском в полтона.',
    ear:'Послушай. Голос стоит на месте, идёт вверх или вниз?',
    mark:'Что означает красная помета? Как найти высоту?',
    book:'Свободный разбор · без изменения расписания'
};
const markExamples = {m:'paraklit',p:'light',r:'eye'};
let data, pieces, current, timer, notes, mode, cardKey, loading, currentTask;
const task = el('task'), entry = el('entry');
const glyph = id => data.signs[id].codepoints.map(cpToChar).join('');
const text = (id,value) => el(id).textContent = value;

function storageWarning() {
    text('storageNote','Хранилище недоступно. Прогресс может потеряться при обновлении страницы.');
}
async function loadCards() {
    if (loading) return;
    loading = true;
    try {
        const [knowledge,line,priidite,fonts] = await Promise.all([
            ...['knowledge','line-296','priidite'].map(async slug=>{
                const response = await fetch('./znamenny/'+slug+'.json');
                if (!response.ok) throw Error();
                return response.json();
            }), document.fonts.load('84px Mezenets')
        ]);
        if (!fonts.length) throw Error();
        data = knowledge;
        pieces = {'line-296':line,priidite};
    } catch {
        text('question','Не удалось загрузить колоду или шрифт. Открой карточки ещё раз.');
        return;
    } finally { loading = false; }
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        for (const [id,item] of Object.entries(saved || {})) {
            if (Number.isFinite(item?.due) && Number.isFinite(item.interval) && item.interval > 0)
                progress[id] = item;
        }
    } catch { storageWarning(); }
    for (const [id,sign] of Object.entries(data.signs)) entry.add(new Option(sign.name,id));
    for (const id of Object.keys(marks)) entry.add(new Option('Помета «'+data.marks[id][0]+'»',id));
    nextCard();
}

function nextCard() {
    if (!data) return;
    stop();
    clearTimeout(timer);
    mode = currentTask || task.value;
    const book = mode === 'book';
    const ids = mode === 'mark' ? Object.keys(marks) :
        mode === 'ear' ? ['stop','eye','dove'] : Object.keys(data.signs);
    const prefix = mode === 'name' ? '' : mode+'.';
    const keys = ids.map(id=>prefix+id);
    const now = Date.now();
    const pending = queue(keys,progress,now);
    const unseen = pending.filter(id=>!progress[id]).length;
    text('counts',book ? '' : 'Новых '+unseen+' · На повторение '+(pending.length-unseen));
    cardKey = mode === 'ear' && unseen === pending.length ?
        pending[Math.floor(Math.random()*pending.length)] : pending[0];
    current = book ? entry.value : cardKey?.slice(prefix.length);
    el('answer').hidden = true;
    el('browse').hidden = !book;
    el('grades').hidden = book;
    el('reveal').hidden = book || !current;
    el('practice').hidden = !current || !['voice','ear'].includes(mode);
    el('tryVoice').hidden = mode !== 'voice';
    text('cue', mode === 'voice' ? 'Послушать первый звук' : '▶ Послушать');
    text('feedback','');
    text('symbol','');
    if (!current) {
        const due = Math.min(...keys.map(k=>progress[k].due));
        text('question','Все карточки пройдены! Следующее повторение — ' +
            new Date(due).toLocaleString('ru',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',second:'2-digit'})+
            '. Для тренировки без оценок выбери «Справочник».');
        timer = setTimeout(nextCard,Math.min(due-now,2147483647));
        return;
    }
    text('question',tasks[mode]);
    const mark = marks[current];
    notes = mark ? [] : exercise(current,data);
    if (mode !== 'ear') text('symbol',mark ? glyph(markExamples[current])+cpToChar(data.marks[current][3]) : glyph(current));
    syncTaskChips();
    if (book) { reveal(); return; }
}

function graph() {
    const box = el('contour');
    box.replaceChildren();
    const top = Math.max(...notes.map(n=>n.degree));
    notes.forEach((n,i)=>{
        const bar = document.createElement('span');
        bar.style.gridColumn = (i+1)+' / span '+n.beats;
        bar.style.gridRow = 2+top-n.degree;
        bar.textContent = n.name+' · '+n.degree+'-я ступень';
        n.node = bar;
        box.append(bar);
    });
    for (const beat of ['Раз','Два']) {
        const label = document.createElement('small');
        label.textContent = beat;
        box.append(label);
    }
    text('rhythm',notes.length===1 ? 'Один звук на оба удара · тихая' :
        (current==='eye'?'Вниз':'Вверх')+' на ступень · две борзые');
}

function example(id) {
    const source = lessons[id][3];
    el('example').hidden = !source;
    el('example').open = !!marks[current];
    if (!source) return;
    const [slug,phrase,index] = source;
    const signs = pieces[slug].phrases[phrase].signs;
    const first = Math.max(0,index-1);
    const clip = signs.slice(first,index+2);
    const sequence = [];
    text('exampleName',(slug==='priidite'?'Приидите, поклонимся':'Благослови, душе')+' · слог «'+signs[index].syllable+'»');
    text('fragment','');
    clip.forEach((s,i)=>{
        const cell = document.createElement('div');
        if (first+i===index) cell.className = 'selected';
        const symbol = document.createElement('div');
        if (s.sprite == null) {
            symbol.className = 'sign-glyphs';
            symbol.textContent = signGlyphs(s);
        } else {
            symbol.className = 'scan';
            symbol.style.backgroundImage = 'url(znamenny/'+slug+'.png)';
            symbol.style.backgroundPosition = -96*(s.sprite%10)+'px '+(-60*Math.floor(s.sprite/10))+'px';
        }
        const names = document.createElement('div');
        names.textContent = s.notes.map(n=>data.scale[n.degree-1].name).join(' → ');
        cell.append(symbol,s.syllable,names);
        el('fragment').append(cell);
        for (const n of s.notes) sequence.push({...n,beats:n.durationUnits/2,node:cell});
    });
    text('explain',slug==='line-296' && clip.some(s=>s.syllable==='го' && s.turnApplied) ?
        'На «го» вместо фа → ми поём фа → ре. Следующее «сло» начинается с ми, поэтому здесь применено опевание.' : '');
    el('playExample').onclick = ()=>play(sequence);
}

function reveal() {
    stop();
    const mark = marks[current];
    const id = mark ? markExamples[current] : current;
    const sign = data.signs[id];
    el('model').hidden = !!mark;
    if (mark) {
        const [letter,name] = data.marks[current];
        text('name','«'+letter+'» · '+name);
        text('reading',mark);
        text('usage',current==='r'?'«Равно» зависит от предыдущего звука.':'У многозвучного знамени степенная помета указывает самый высокий звук.');
    } else {
        const direction = {eye:'Вниз',dove:'Вверх',stop:'Ровно'};
        text('name',mode==='ear' ? direction[id]+' · пример — '+sign.name.toLowerCase() : sign.name);
        if (mode==='ear') text('symbol',glyph(id));
        text('reading',lessons[id][1]);
        graph();
        text('usage',lessons[id][2]+' '+(mode==='ear' ? 'По одному напеву нельзя однозначно определить знак.' :
            'Точную высоту ищи по помете и соседним знамёнам.'));
    }
    example(id);
    text('refs','Е. А. Григорьев · ');
    const refs = mark ? [String(data.marks[current][4]),'19'] : [...sign.refs.split(', '),'17','19','26'];
    const pages = new Set();
    for (const ref of refs) {
        const page = parseInt(ref);
        if (pages.has(page)) continue;
        if (pages.size) el('refs').append(' · ');
        pages.add(page);
        const link = document.createElement('a');
        link.href = './znamenny/sources/grigoriev.pdf#page='+page;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'с. '+ref;
        el('refs').append(link);
    }
    el('reveal').hidden = true;
    el('answer').hidden = false;
    if (mode==='book') return;
    el('grades').replaceChildren();
    for (const [grade, label] of Object.entries(labels)) {
        const {interval} = schedule(progress[cardKey], grade, Date.now());
        const button = document.createElement('button');
        button.className = 'btn';
        button.textContent = label;
        const time = document.createElement('small');
        time.textContent = interval < 86400000 ? interval/60000 + ' мин' : interval/86400000 + ' дн.';
        button.append(time);
        button.onclick = () => {
            progress[cardKey] = schedule(progress[cardKey], grade, Date.now());
            try { localStorage.setItem(key, JSON.stringify(progress)); }
            catch { storageWarning(); }
            nextCard();
            el('reveal').focus();
        };
        el('grades').append(button);
    }
    el('name').focus({preventScroll:true});
}
el('name').tabIndex = -1;
el('reveal').onclick = reveal;
el('normal').onclick = ()=>play(notes);
el('slow').onclick = ()=>play(notes,{slow:true});
el('cue').onclick = ()=>play(mode==='voice' ? [{...notes[0],beats:2}] : notes);
el('tryVoice').onclick = ()=>play(notes,{voice:true});
el('octave').onchange = ()=>{stop(); text('feedback','')};
task.onchange = () => { currentTask = null; syncTaskChips(); nextCard(); };
entry.onchange = nextCard;
function syncTaskChips() {
    const chips = el('taskChips').querySelectorAll('button');
    chips.forEach(b => b.classList.toggle('on', b.dataset.task === currentTask));
}
el('taskChips').querySelectorAll('button').forEach(button => {
    button.onclick = () => {
        currentTask = button.dataset.task;
        task.value = currentTask;
        syncTaskChips();
        nextCard();
    };
});
function initCards() {
    if (!data) loadCards();
    else if (el('answer').hidden) nextCard();
}
window.__initCards = initCards;
function switchSection(cards) {
    // Единая точка переключения: останавливает запись/воспроизведение и
    // синхронизирует нижнюю навигацию (mobile).
    if (window.showSection) window.showSection(cards ? 'cards' : 'sing');
    el('cardsTab').setAttribute('aria-pressed', cards);
    el('singTab').setAttribute('aria-pressed', !cards);
    if (!cards) {
        stop(); text('feedback','');
        if (chant) drawGraph();
    } else initCards();
}
el('cardsTab').disabled = false;
el('cardsTab').onclick = () => switchSection(true);
el('singTab').onclick = () => switchSection(false);
