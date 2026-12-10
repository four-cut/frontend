"""KCC-Ganpan.otf 가 가진 글자 범위를 TS 파일로 뽑는다.

    python3 scripts/gen-ganpan-glyphs.py > src/frameBuilder/ganpanGlyphs.ts

fontTools 가 필요하다(pip install fonttools).

간판체는 한글 11,172자를 모두 갖고 있어 글자가 연속된 구간이 길다. 글자를
하나씩 나열하는 juaGlyphs.ts 와 달리 [시작, 끝] 구간으로 적는다.
"""
import pathlib

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
cps = sorted(TTFont(ROOT / 'assets/fonts/KCC-Ganpan.otf').getBestCmap())

ranges = []
start = prev = cps[0]
for cp in cps[1:]:
    if cp == prev + 1:
        prev = cp
        continue
    ranges.append((start, prev))
    start = prev = cp
ranges.append((start, prev))

print('''/**
 * KCC-Ganpan 에 들어 있는 글자의 구간 목록. 이 파일은 손으로 고치지 않는다.
 *
 * [시작, 끝] 코드 포인트를 차례로 이어 적었다(둘 다 포함, 오름차순).
 * Skia 는 없는 글자를 다른 서체로 바꿔 그려 주지 않아서, 어느 글자를 간판체로
 * 그릴 수 있는지 미리 알아야 한다(textFonts.splitTextRuns). 한글 완성형
 * 11,172자와 가나는 모두 있고, 한자와 이모지는 없다.
 *
 * 서체 파일을 바꾸면 다시 만든다:
 *   python3 scripts/gen-ganpan-glyphs.py > src/frameBuilder/ganpanGlyphs.ts
 */
// prettier-ignore
export const GANPAN_RANGES: readonly number[] = [''')
for i in range(0, len(ranges), 4):
    chunk = ranges[i:i + 4]
    print('  ' + ' '.join(f'0x{a:x}, 0x{b:x},' for a, b in chunk))
print('];')
