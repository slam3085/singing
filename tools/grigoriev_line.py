from pathlib import Path
import base64, hashlib, io, json, wave
from PIL import Image
import numpy as np
from music21 import stream, note, tempo, converter
root=Path(__file__).resolve().parent
chant_dir=root.parent/'znamenny'
obikhod=root.parent/'data/obikhod'
scan=obikhod/'obikhod_296.jpg'
book=obikhod/'sources/grigoriev.pdf'
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
assert sha(scan)=='0eec7075f7f2b18a87f78717f1f3e96bb780a6d0a18868a0cfc4000af33a052e'
assert sha(book)=='3434c6c449b2e4a7759bdb72ea2fffc71dbc4246d9231c2e282a7dd096385e72'
def save(name,obj):
    (chant_dir/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
scale=[55,57,59,60,62,64,65,67,69,70,72,74]
kb=dict(source=dict(title="Е. А. Григорьев. Пособие по изучению церковного пения и чтения",edition="Рига, 2001, 2-е издание",pages=318,sha256=sha(book),url="https://samstar-biblio.ucoz.ru/KnigiRaznye/Grigoriev_ch-bel.pdf"),
 index={"9–12":"Звукоряд и выбор высоты","17–20":"Длительности и чтение помет","20–28":"Однотоновые и двухтоновые знамёна","36–38":"Указательные пометы","43–48":"Упражнения и контрольные разводы","49–103":"Осмогласие","241–252":"Таблицы знамён","253–290":"Лица и фиты","291–310":"Попевки"},
 scale=[dict(degree=i+1,name=n,midiExample=m) for i,(n,m) in enumerate(zip("ут ре ми ут ре ми фа соль ля фа соль ля".split(),scale))],
 tuning="С. 9–12. Четыре согласия по три ступени. Условно ступень 7 = F4. Для пения можно транспонировать.",
 duration=dict(page=17,unitsPerBeat=2,units={"вельми борзая":1,"борзая":2,"тихая":4,"статия":8}),
 marks={"m":["м","мало повыше",7,"U+1CF06",9],"p":["п","повыше",8,"U+1CF07",9],"r":["р","равно","previous.final","U+1CF22",36]},
 rules={"top":"С. 19. Степенная помета указывает верхний звук группы.",
 "ravno":"С. 27, 36. Равно повторяет последнюю высоту предыдущего знамени.",
 "rise":"С. 26, 243 №26. Для обычного голубчика без пометы взять две ступени снизу перед следующим звуком.",
 "turn":"С. 26. При совпадении конца нисходящей пары с первым звуком следующего знамени понизить конец на одну ступень. Проверять контекст.",
 "duration":"Цифры пособия умножены на два для целых durationUnits."},
 notation="offsets — ступени от пометы, для голубчика от следующего опорного звука. Коды — кандидаты для Mezenets, без реконструкции всех графических признаков.",signs={})
for key,name,cp,offsets,refs in [
 ("paraklit","Параклит",0x52,[0],"21 №8, 244 №60"),
 ("stop","Стопица",0x56,[0],"20 №1, 242 №1"),
 ("eye","Стопица с очком",0x57,[0,-1],"25 №1, 242 №4"),
 ("dove","Голубчик борзый",0x5e,[-2,-1],"26 №1, 243 №26"),
 ("light","Крюк светлый",0x50,[0],"21 №6, 244 №46"),
 ("plain","Крюк простой",0x50,[0],"21 №4, 244 №44"),
 ("dark","Крюк мрачный",0x50,[0],"21 №5, 244 №45"),
 ("triple","Крюк тресветлый",0x50,[0],"21 №7, 244 №47"),
 ("stick","Палка",0x5c,[0],"21 №9, 242 №14"),
 ("comma","Запятая",0x5d,[0],"20 №2, 242 №22")]:
    mod={"light":["U+1CF31"],"dark":["U+1CF30"],"triple":["U+1CF32"]}.get(key,[])
    kb["signs"][key]=dict(name=name,codepoints=[f"U+{0x1cf00+cp:X}"]+mod,offsets=offsets,units=[4] if len(offsets)==1 else [2,2],refs=refs)
from expand_cards import extend
extend(kb["signs"])
save("knowledge.json",kb)
data=[
 ("Бла","paraklit","m",[398,138,631,276],[404,182,460,219]),
 ("го","eye","r",[675,139,836,275],[687,177,720,231]),
 ("сло","dove",None,[932,140,1094,273],None),
 ("ви","light","p",[1127,133,1347,270],[1133,170,1183,209]),
 ("ду","stop","m",[1461,139,1610,269],[1470,178,1525,209]),
 ("ше","eye","r",[1685,137,1826,271],[1695,171,1730,230]),
 ("мо","dove",None,[440,351,569,488],None),("я","light","p",[590,351,818,488],[610,392,660,435])]
def decode(turn):
    signs=[]
    for i,(s,k,m,box,red) in enumerate(data):
        rule=kb["signs"][k]
        if m=="r": high=signs[-1]["notes"][-1]["degree"]
        elif m: high=kb["marks"][m][2]
        else: high=kb["marks"][data[i+1][2]][2]
        degrees=[high+x for x in rule["offsets"]]
        applied=False
        if k=="eye" and data[i+1][1]=="dove" and turn:
            following=kb["marks"][data[i+2][2]][2]-2
            if degrees[-1]==following:
                degrees[-1]-=1
                applied=True
        glyphs=[dict(role="base",codepoints=rule["codepoints"])]
        if m:glyphs.append(dict(role="mark",codepoints=[kb["marks"][m][3]]))
        notes=[dict(id=f"n{i+1}-{j+1}",degree=d,midi=scale[d-1],durationUnits=u) for j,(d,u) in enumerate(zip(degrees,rule["units"]))]
        signs.append(dict(id=f"s{i+1}",name=rule["name"],syllable=s,rule=k,mark=m,bbox=box,markBox=red,glyphs=glyphs,turnApplied=applied,notes=notes,verification="manual_required"))
    return signs
line=decode(True)
alternative=decode(False)
chant=dict(id="obikhod-296-l1",title="Благослови, душе — первая строка",tradition="знаменный распев",
 source=dict(file="data/obikhod/obikhod_296.jpg",sha256=sha(scan),annotator=None,recording=None),
 verification="manual_required",tuning=dict(a4Hz=440),playback=dict(secondsPerUnit=.20),
 phrases=[dict(id="p1",text="Благослови, душе",breathAfter=False,signs=line[:6])],lookahead=line[6:],withoutTurn=alternative[:6])
save("line-296.json",chant)
im=Image.open(scan).convert("RGB")
def embed(box):
    b=io.BytesIO()
    im.crop(tuple(box)).save(b,format="JPEG",quality=96)
    return "data:image/jpeg;base64,"+base64.b64encode(b.getvalue()).decode()
def audio(signs,stem):
    samples=[]
    part=stream.Part()
    part.append(tempo.MetronomeMark(number=75))
    for s in signs[:6]:
        for i,n in enumerate(s["notes"]):
            dur=n["durationUnits"]
            x=note.Note(n["midi"],quarterLength=dur/4)
            if not i:x.lyric=s["syllable"]
            part.append(x)
            t=np.arange(4800*dur)/24000
            angle=2*np.pi*440*(2**((n["midi"]-69)/12))*t
            samples.append((np.sin(angle)+.18*np.sin(2*angle))*np.clip(np.minimum(t/.025,(t[-1]-t)/.06),0,1))
    part.write("midi",fp=str(chant_dir/(stem+".mid")))
    with wave.open(str(chant_dir/(stem+".wav")),"wb") as w:
        w.setparams((1,2,24000,0,"NONE","not compressed"))
        w.writeframes((np.concatenate(samples)*15500).astype("<i2").tobytes())
    seq=[n["midi"] for s in signs[:6] for n in s["notes"]]
    assert [n.pitch.midi for n in converter.parse(str(chant_dir/(stem+".mid"))).recurse().notes]==seq
    assert sum(map(len,samples))==115200
audio(line,"line-296")
audio(alternative,"without-turn")
labels={62:"ре",64:"ми",65:"фа",67:"соль"}
cards=""
for s in line[:6]:
    x,y,X,Y=s["bbox"]
    notes=" · ".join(labels[n["midi"]] for n in s["notes"])
    cards+=f"""<article><img src="{embed([x,132,X,276])}" alt="{s['name']}"><b>{s['syllable']}</b>
    <strong>{notes}</strong><small>{s['name']}<br>{kb['marks'][s['mark']][1] if s['mark'] else 'без пометы'}</small></article>"""
html=f"""<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Обиход · 296</title><style>
body{{background:#f8f6ed;color:#262b33;max-width:1060px;margin:4vw auto;padding:0 18px;font:17px/1.5 system-ui}}
h1{{font:clamp(32px,5vw,56px) Georgia;margin:12px 0}}em,strong{{color:#963321}}.row{{width:100%;margin:16px 0}}
section{{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:7px}}
article{{text-align:center;background:#fffdf6;padding:8px 3px;border:2px solid transparent;border-radius:10px}}
article.active{{border-color:#963321;background:#ffedc8}}article img{{max-width:96%;height:78px;object-fit:contain}}
b,strong,small{{display:block}}b{{font:30px Georgia}}small{{font-size:13px}}audio{{width:100%}}a{{color:#80422d}}
</style><p>ОБИХОД　/　296　 ·　 <em>Учебная реконструкция</em></p><h1>Благослови, душе</h1>
<img class="row" src="{embed([0,121,1867,348])}" alt="Первая строка скана"><section>{cards}</section>
<p>С опеванием · «го» и «ше» заканчиваются на ре</p><audio controls src="line-296.wav"></audio>
<p>Для сравнения без опевания · оба окончания на ми</p><audio controls src="without-turn.wav"></audio>
<p>Карточки показывают основной вариант. Последний слог проверяется по началу следующей строки, «мо-я». Фа и темп выбраны для демонстрации. Это не эталонная запись.</p>
<a href="https://raw.githubusercontent.com/slam3085/singing/mobile-pwa/data/obikhod/sources/grigoriev.pdf#page=26">Григорьев, с. 26 (PDF, 12 МБ)</a> · <a href="line-296.json">Разметка</a> · <a href="knowledge.json">База</a> · <a href="line-296.mid">MIDI</a>
<script>const cards=document.querySelectorAll('article'),players=document.querySelectorAll('audio');
for (const a of players){{a.onplay=()=>players.forEach(b=>{{if(b!==a)b.pause()}});a.ontimeupdate=()=>{{if(!a.paused)cards.forEach((c,i)=>c.classList.toggle('active',i===Math.floor(a.currentTime/.8)))}};a.onpause=()=>cards.forEach(c=>c.classList.remove('active'))}}</script></html>"""
(chant_dir/"index.html").write_text(html,encoding="utf-8")
