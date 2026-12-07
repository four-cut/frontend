"""Jua-Regular.ttf 가 가진 글자 목록을 TS 파일로 뽑는다.

    python3 scripts/gen-jua-glyphs.py > src/frameBuilder/juaGlyphs.ts

fontTools 가 필요하다(pip install fonttools).
"""
import json
import pathlib

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
cmap = TTFont(ROOT / 'assets/fonts/Jua-Regular.ttf').getBestCmap()

ascii_missing = [chr(c) for c in range(0x20, 0x7F) if c not in cmap]
assert ascii_missing == ['`'], f'ASCII 범위가 달라졌다: {ascii_missing!r}'

chars = ''.join(chr(c) for c in sorted(cmap) if not 0x20 <= c <= 0x7E)
assert "'" not in chars and '\\' not in chars

STEP = 60
lines = [
    '  ' + json.dumps(chars[i:i + STEP], ensure_ascii=False).replace('"', "'") + ' +'
    for i in range(0, len(chars), STEP)
]
lines[-1] = lines[-1][:-2] + ';'

print('''/**
 * Jua-Regular 에 들어 있는 글자 목록. 이 파일은 손으로 고치지 않는다.
 *
 * Jua 는 한글 2,367자(KS X 1001 완성형)뿐이라 '쀠'·'똠' 같은 글자가 없다.
 * Skia 는 없는 글자를 다른 서체로 바꿔 그려 주지 않아서, 어느 글자를 Jua 로
 * 그릴 수 있는지 미리 알아야 한다(textFonts.splitTextRuns).
 *
 * 출력 가능한 ASCII(U+0020~007E)는 '`' 하나만 빼고 모두 있어서 코드로
 * 따로 판단하고, 여기에는 그 밖의 글자만 둔다.
 *
 * 서체 파일을 바꾸면 다시 만든다:
 *   python3 scripts/gen-jua-glyphs.py > src/frameBuilder/juaGlyphs.ts
 */
export const JUA_NON_ASCII_GLYPHS =''')
print('\n'.join(lines))
