"""Григорьев, упражнение 1, с. 43. Ручной ввод знамён и отдельный ключ с. 45."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'znamenny'))
from decode import decode, sequence

inputs = 'd2/ j1 z3/ s4/ v5~ c6 d7 g8 k7^ u7 l6+~ t5 b4/ s5 t6o z4 a3 x2'.split()
# Ступень:длительность, цифры пособия до пересчёта в durationUnits.
answers = '2:1 1:4 3:1 4:1 5:3,4:1 6:2 7:2 8:4 7:1,8:1 7:4 6:3,4:1 5:4 4:1 5:2 6:2,6:1,5:1 4:2 3:4 2:4'.split()
assert len(inputs)==len(answers)==18
correct=tones=lengths=count=0
decoded=sequence(inputs)
for i,(token,key) in enumerate(zip(inputs,answers),1):
    expected=[tuple(map(int,p.split(':'))) for p in key.split(',')]
    result=next(decoded)[1]
    count+=len(expected)
    tones+=sum(a[0]==b[0] for a,b in zip(result,expected))
    lengths+=sum(a[1]==b[1] for a,b in zip(result,expected))
    correct+=result==expected
    if result!=expected: print(i,token,result,expected)
print(f'Знамёна {correct}/18, высоты {tones}/{count}, длительности {lengths}/{count}')
assert decode('sr/',7)[1]==[(7,1)]
for token in ['q5','s13','sr','v1~','k12^']:
    try: decode(token)
    except (ValueError, KeyError): continue
    raise AssertionError(token)
assert next(sequence(['v8~','s7']))[1]==[(8,3),(6,1)]
assert next(sequence(['v8~','s6']))[1]==[(8,3),(7,1)]
assert correct==18

# Второе упражнение. После первого прогона добавлены № 2, 8, 17.
cases = ['p9+','k8_~','b7','v6','s4/','c5/','g6','t9^','b8~','z6','s7','m8','u5','l8+~','d7/','a6','v5_','j3','x2']
keys = '9:4 8:2,7:1,6:1 7:2 6:4 4:1 5:1 6:4 9:3,10:1 8:1,7:1 6:2 7:2 8:4 5:4 8:3,6:1 7:1 6:4 5:4,4:2 3:4 2:4'.split()
assert len(cases)==len(keys)==19
hits=0
for i,(token,key) in enumerate(zip(cases,keys)):
    if token is None: continue
    expected=[tuple(map(int,p.split(':'))) for p in key.split(',')]
    context=[token]
    if i+1<len(cases) and cases[i+1]: context.append(cases[i+1])
    actual=next(sequence(context))[1]
    if actual!=expected: print(i+1,token,actual,expected)
    hits+=actual==expected
print(f'Упражнение 2: {hits}/19, пропущено {cases.count(None)}')
assert hits==19

# С. 43, контроль № 3, ответы с. 46. При первом прогоне не поддерживался № 17.
tokens='p7 u5 c6/ l7/ l8+ s7~ z5 t6o k6_ s5/ b6/ v7^ g5_~ z4/ m5 l10 l9+o a7 j6 x7'.split()
keys='7:2 5:4 6:1 7:1 8:4 7:1,6:1 5:2 6:2,6:1,5:1 6:2,4:2 5:1 6:1 7:3,8:1 5:4,4:1,3:1 4:1 5:4 10:2 9:2,9:1,8:1 7:4 6:4 7:4'.split()
hits=0
for i,token in enumerate(tokens):
    expected=[tuple(map(int,p.split(':'))) for p in keys[i].split(',')]
    try:
        actual=next(sequence(tokens[i:]))[1]
    except ValueError:
        actual=None
    if actual!=expected: print(i+1,token,actual,expected)
    hits+=actual==expected
print(f'Упражнение 3: {hits}/20')
assert hits==20
