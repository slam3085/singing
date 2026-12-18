"""Разбор ручной записи. Сканирование и распознавание не выполняются."""
from pathlib import Path
import json, hashlib, re
ROOT = Path(__file__).resolve().parent
KB = json.loads((ROOT/'knowledge.json').read_text())
BOOK = ROOT/'sources/grigoriev.pdf'
# Григорьев, с. 20–23, 34–35. Цифры длительности из пособия.
RULES = {
 's': ('Стопица',2), 'k': ('Крюк простой',2), 'l': ('Крюк светлый',2),
 'd': ('Крюк мрачный',2), 'p': ('Параклит',2), 'c': ('Запятая',2),
 'z': ('Запятая с крыжем',2), 'b': ('Палка',2), 'a': ('Статья простая',4),
 'm': ('Статья мрачная',4), 't': ('Статья светлая',4),
 'j': ('Статья с запятой',4), 'u': ('Статья с крыжем',4),
 'v': ('Стрела простая',4), 'g': ('Стрела громная',4), 'x': ('Крыж',4)}
def decode(token, previous=None):
    match = re.fullmatch(r'([a-z])(1[012]|[1-9]|r)([/+~^o]?|[+][~o]|_~?)',token)
    if not match: raise ValueError(token)
    rule, mark, mod = match.groups()
    if rule not in RULES: raise ValueError(token)
    name, length = RULES[rule]
    degree = previous if mark=='r' else int(mark)
    if not degree: raise ValueError('Нет опоры для равно')
    if mod=='/':
        if length!=2: raise ValueError(token)
        name += ' с отсечкой'
        length=1
    if mod.startswith('+'):
        if length!=2: raise ValueError(token)
        name += ' с задержкой'
        length=4
    pairs=[(degree,length)]
    if mod.startswith('_'):
        if length not in (2,4): raise ValueError(token)
        name += ' с подчашием'
        pairs.append((degree-1,2))
    if mod.endswith('~'):
        if length not in (2,4): raise ValueError(token)
        name += ' с подвёрткой'
        last,u=pairs.pop()
        pairs.extend([(last,u-1),(last-1,1)])
    if mod=='^':
        if length not in (2,4): raise ValueError(token)
        name += ' с зевком'
        pairs=[(degree,length-1),(degree+1,1)]
    if mod.endswith('o'):
        if length!=4: raise ValueError(token)
        name += ' с облачком'
        pairs=[(degree,2),(degree,1),(degree-1,1)]
    if any(not 1<=d<=12 for d,_ in pairs): raise ValueError(token)
    return name,pairs

def sequence(tokens,previous=None):
    """Опевание нисходящего окончания перед совпадающей опорой, с. 26 и 35."""
    for i,token in enumerate(tokens):
        name,pairs=decode(token,previous)
        turn=False
        if len(pairs)>1 and pairs[-1][0]<pairs[-2][0] and i+1<len(tokens):
            following=tokens[i+1]
            if following[1]=='r':
                raise ValueError('Нисходящая группа перед равно требует ручного разбора')
            degree,length=pairs[-1]
            if decode(following)[1][0][0]==degree:
                if degree<=1: raise ValueError('Выход за звукоряд')
                pairs[-1]=(degree-1,length)
                turn=True
        previous=pairs[-1][0]
        yield name,pairs,turn

# Координаты x разделяют знамёна. y и x даны в масштабе рабочей копии.
P23=[
 ('Приидите, поклонимся Цареви нашему Богу.',[
 (93,164,[127,199,236,343,440,562,637,757,862,963,1055,1150,1260,1385,1462,1580,1643],
 'При и дѣ те по кло ним ся Ца ре ви на ше му Бо гу','z5 s6 l7 s7 s7 c6 v7 s7 s7 s7 s7 s7 s7 c6 m7 x5')]),
 ('Приидите, поклонимся Христу Цареви и Богу нашему.',[
 (243,314,[132,202,229,317,392,515,582,705,855,905,1030,1100,1172,1245,1325,1444,1500,1610,1685,1750],
 'При и дѣ те по кло ним ся Хри сту Ца ре ви и Бо гу на ше му','z5 s6 l7 s7 s7 c6 v7 s7 c6 v7 s7 s7 s7 s7 m7 c6 a7 b6 x5')]),
 ('Приидите, поклонимся и припадем к самому Господу Исусу Христу Цареви и Богу нашему.',[
 (394,468,[132,209,249,351,430,549,622,758,873,974,1070,1176,1343,1457,1535,1655],
 'При и дѣ те по кло ним ся и при па дем к·са мо му','z5 s6 l7 s7 s7 c6 v7 s7 s7 s7 s7 v7 s7 c6 v7'),
 (547,614,[109,227,312,395,470,545,685,752,872,947,1020,1120,1178,1270,1331,1466,1536,1604],
 'Го спо ду І су су Хри сту Ца ре ви и Бо гу на ше му','v7 s7 s7 s7 s7 s7 c6 v7 s7 s7 s7 c6 a7 c6 v7 b6 x5')])]
P108=[
 ('Отче наш, Иже еси на небесех,',[
 (651,702,[160,226,272,362,417,456,489,541,590,626,668,708],'От че наш И же е си на не бе сѣх','p7/ sr/ kr/ l8/ s7/ sr/ kr/ kr/ sr/ sr/ ar')]),
 ('Да святится имя Твое, да приидет Царствие Твое,',[
 (732,773,[150,215,273,335,375,418,469,535,599,645,692,746,798],'да свя тит ся и мя Тво е да при и дет','c5/ sr/ k7/ sr/ l8/ s7/ sr/ kr/ sr/ sr/ kr/ sr/'),
 (802,843,[147,214,266,326,372,403],'Цар стви е Тво е','l8/ s7/ sr/ sr/ ar')]),
 ('Да будет воля Твоя, яко на небеси и на земли.',[
 (870,911,[148,202,259,331,377,430,501,555,606,639,695,739,774,809,850],'да бу дет во ля Тво я я ко на не бе си и','c5/ k7/ sr/ l8/ s7/ sr/ kr/ kr/ sr/ l8/ s7/ sr/ sr/ sr/'),
 (942,981,[134,198,253,300],'на зем ли','sr/ sr/ ar')]),
 ('Хлеб наш насущный даждь нам днесь,',[
 (1006,1049,[165,257,379,424,470,516,561,686,793,845],'Хлѣб наш на су щны и даждь намъ днесь','kr/ kr/ sr/ l8/ s7/ sr/ kr/ sr/ ar')]),
 ('И остави нам долги наша, якоже и мы оставляем должником нашим.',[
 (1081,1121,[130,180,220,279,326,422,477,530,600,636,692,731,770,818],'и о ста ви нам дол ги на ша я ко же и','c5/ sr/ k7/ sr/ sr/ l8/ s7/ kr/ sr/ kr/ sr/ sr/ sr/'),
 (1147,1189,[131,195,245,297,360,439,493,576,656,735,776],'мы о став ля ем дол жни ком на шим','l8/ sr/ sr/ kr/ sr/ sr/ sr/ kr/ kr/ ar')]),
 ('И не введи нас во искушение, но избави нас от лукаваго.',[
 (1216,1258,[133,187,255,296,355,429,481,517,566,618,652,711,778],'и не вве ди нас во ис ку ше ни е но','c5/ sr/ sr/ k7/ kr/ sr/ sr/ sr/ l8/ s7/ sr/ sr/'),
 (1286,1327,[105,158,203,251,307,365,406,462,503,547],'из ба ви нас от лу ка ва го','sr/ c6/ sr/ sr/ c5/ s6/ l7/ sr/ xr')])]

def build(page,rows,slug,title,tradition,seconds):
    import pymupdf
    from PIL import Image,ImageOps
    doc=pymupdf.open(BOOK)
    pix=doc[page-1].get_pixmap(matrix=pymupdf.Matrix(4,4))
    scan=Image.frombytes("RGB",(pix.width,pix.height),pix.samples).convert("L")
    def coord(x,y):
        if page==23: return round(130+x*1920/1800),round(1270+y*1920/1800)
        return round(x*pix.width/1062),round(y*pix.height/1550)
    phrases=[]
    images=[]
    previous=None
    for text,lines in rows:
        signs=[]
        decoded=sequence(' '.join(row[-1] for row in lines).split(),previous)
        for y,b,xs,words,tokens in lines:
            assert len(xs)-1==len(words.split())==len(tokens.split()), words
            for x,r,word,token in zip(xs,xs[1:],words.split(),tokens.split()):
                name,pairs,turn=next(decoded)
                # С. 22: при исполнении конечный крыж удлинён с 4 до 4+2.
                if token.startswith('x'): pairs=[(pairs[0][0],6)]
                previous=pairs[-1][0]
                box=coord(x,y)+coord(r,b)
                img=scan.crop(box)
                if token=='l7': img=img.crop((0,0,img.width,68))
                if token=='z5': img=img.crop((5,0,img.width,img.height))
                if token=='p7/': img=img.crop((0,0,img.width,68))
                if token=='s6/': img=img.crop((0,0,77,82))
                if token=='l7/': img=img.crop((21,0,img.width,img.height))
                img=img.crop(ImageOps.invert(img).point(lambda n:255 if n>140 else 0).getbbox())
                img.thumbnail((146,90))
                i=len(images)
                images.append(img)
                notes=[dict(id=f'n{i+1}-{j+1}',degree=d,midi=KB['scale'][d-1]['midiExample'],durationUnits=u*2) for j,(d,u) in enumerate(pairs)]
                signs.append(dict(id=f's{i+1}',name=name,rule=token[0],mark=re.match(r'[a-z](\d+|r)',token)[1],token=token,turnApplied=turn,
                  syllable=word,bbox=box,sprite=i,notes=notes,verification='manual_required'))
        phrases.append(dict(id=f'p{len(phrases)+1}',text=text,signs=signs,breathAfter=False))
    # Единый чистый образец для повторов знака, без соседних букв.
    samples=([16,1,37,3,5,6,14,15,32,33] if page==23 else
             [0,12,18,15,16,27,11,13,90,94,95,97])
    flat=[s for phrase in phrases for s in phrase['signs']]
    lookup={flat[i]['token']:j for j,i in enumerate(samples)}
    for sign in flat: sign['sprite']=lookup[sign['token']]
    count=len(images)
    images=[images[i] for i in samples]
    sheet=Image.new('L',(1600,100*((len(images)+9)//10)),255)
    for i,img in enumerate(images):
        sheet.paste(img,(i%10*160+(160-img.width)//2,i//10*100+(100-img.height)//2))
    sheet.save(ROOT/(slug+'.png'))
    chant=dict(id=slug,title=title,tradition=tradition,verification='manual_required',
        source=dict(file='sources/grigoriev.pdf',page=page,sha256=KB['source']['sha256'],annotator=None),
        playback=dict(secondsPerUnit=seconds),phrases=phrases)
    (ROOT/(slug+'.json')).write_text(json.dumps(chant,ensure_ascii=False,indent=2)+'\n')
    print(slug,count,sum(n['durationUnits'] for p in phrases for s in p['signs'] for n in s['notes'])*seconds)

if __name__=='__main__':
    assert hashlib.sha256(BOOK.read_bytes()).hexdigest()==KB['source']['sha256']
    build(23,P23,'priidite','Приидите, поклонимся','знаменное пение',0.15)
    build(108,P108,'otche','Отче наш','псаломская погласица · чтение',0.12)
