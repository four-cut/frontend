import {
  hasGanpanGlyph,
  hasJuaGlyph,
  normalizeWeight,
  splitTextRuns,
} from '../../src/frameBuilder/textFonts';

describe('splitTextRuns', () => {
  it('쌍자음·겹모음 글자와 홀자모를 모두 Pretendard 한 조각으로 둔다', () => {
    // Jua 에 없어서 저장 결과에서 빈 네모로 깨지던 글자들이 섞여 있다.
    expect(splitTextRuns('ㅃㅟ 뛔쀼 뀌웨 Ab1', 700)).toEqual([
      {text: 'ㅃㅟ 뛔쀼 뀌웨 Ab1', fontFamily: 'Pretendard-Bold'},
    ]);
  });

  it('가나·한자·전각 기호는 일본어 서체 조각으로 나눈다', () => {
    expect(splitTextRuns('안녕あア漢。!', 400)).toEqual([
      {text: '안녕', fontFamily: 'Pretendard-Regular'},
      {text: 'あア漢。', fontFamily: 'ShinRetroMaruGothic-Regular'},
      {text: '!', fontFamily: 'Pretendard-Regular'},
    ]);
  });

  it('이모지(서로게이트 쌍)를 반으로 쪼개지 않는다', () => {
    const runs = splitTextRuns('A😀', 600);
    expect(runs.map(run => run.text).join('')).toBe('A😀');
    expect(runs).toHaveLength(1);
  });
});

describe('normalizeWeight', () => {
  it('서체 파일이 없는 500 은 600 으로 그린다', () => {
    expect(normalizeWeight(400)).toBe(400);
    expect(normalizeWeight(500)).toBe(600);
    expect(normalizeWeight(600)).toBe(600);
    expect(normalizeWeight(700)).toBe(700);
  });
});

describe('Jua 서체', () => {
  it('Jua 에 있는 글자는 Jua 로, 없는 글자는 Pretendard Bold 로 그린다', () => {
    // '쀠' 는 Jua 에 없는 글자다.
    expect(splitTextRuns('안녕 Hi 쀠!', 400, 'jua')).toEqual([
      {text: '안녕 Hi ', fontFamily: 'Jua-Regular'},
      {text: '쀠', fontFamily: 'Pretendard-Bold'},
      {text: '!', fontFamily: 'Jua-Regular'},
    ]);
  });

  it('가나·한자는 일본어 서체 Bold 로, 백틱은 Pretendard 로 그린다', () => {
    expect(splitTextRuns('あ`', 400, 'jua')).toEqual([
      {text: 'あ', fontFamily: 'ShinRetroMaruGothic-Bold'},
      {text: '`', fontFamily: 'Pretendard-Bold'},
    ]);
  });

  it('font 가 없으면 예전과 똑같이 그린다', () => {
    expect(splitTextRuns('안녕', 400)).toEqual([
      {text: '안녕', fontFamily: 'Pretendard-Regular'},
    ]);
  });
});

describe('hasJuaGlyph', () => {
  it('KS X 1001 밖의 한글과 이모지는 없다고 본다', () => {
    expect(hasJuaGlyph('가')).toBe(true);
    expect(hasJuaGlyph('ㅃ')).toBe(true);
    expect(hasJuaGlyph('♥')).toBe(true);
    expect(hasJuaGlyph('똠')).toBe(false);
    expect(hasJuaGlyph('😀')).toBe(false);
    expect(hasJuaGlyph('`')).toBe(false);
  });
});

describe('간판체', () => {
  it('한글은 모두 간판체로, 한자·이모지는 기본 서체 Bold 로 그린다', () => {
    // '똠' 은 Jua 에는 없지만 간판체에는 있다.
    expect(splitTextRuns('똠 Hi あ漢😀', 400, 'ganpan')).toEqual([
      {text: '똠 Hi あ', fontFamily: 'KCC-Ganpan'},
      {text: '漢', fontFamily: 'ShinRetroMaruGothic-Bold'},
      {text: '😀', fontFamily: 'Pretendard-Bold'},
    ]);
  });
});

describe('hasGanpanGlyph', () => {
  it('구간 끝 글자까지 맞게 찾는다', () => {
    expect(hasGanpanGlyph(' ')).toBe(true); // 첫 구간의 시작
    expect(hasGanpanGlyph('~')).toBe(true); // 첫 구간의 끝
    expect(hasGanpanGlyph('가')).toBe(true);
    expect(hasGanpanGlyph('힣')).toBe(true);
    expect(hasGanpanGlyph('ア')).toBe(true);
    expect(hasGanpanGlyph('漢')).toBe(false);
    expect(hasGanpanGlyph('😀')).toBe(false);
    expect(hasGanpanGlyph('\u0001')).toBe(false);
  });
});
