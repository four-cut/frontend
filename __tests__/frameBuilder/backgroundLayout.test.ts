import {
  averageColorHex,
  backgroundRect,
  clampBackgroundTransform,
  coversCanvas,
  DEFAULT_BACKGROUND_TRANSFORM,
  MAX_BACKGROUND_SCALE,
  MIN_BACKGROUND_SCALE,
  zoomBackgroundTransform,
} from '../../src/frameBuilder/backgroundLayout';

describe('backgroundRect', () => {
  it('기본값은 예전처럼 가운데를 꽉 채운다', () => {
    // 3:4 사진을 1200x2176 캔버스에 — 높이에 맞춰 키우고 좌우를 자른다.
    const rect = backgroundRect(3000, 4000, 1200, 2176);
    expect(rect.height).toBeCloseTo(2176);
    expect(rect.width).toBeCloseTo(1632);
    expect(rect.x).toBeCloseTo((1200 - 1632) / 2);
    expect(rect.y).toBeCloseTo(0);
    expect(coversCanvas(rect, 1200, 2176)).toBe(true);
  });

  it('캔버스 크기가 달라도 같은 비율 자리에 놓인다', () => {
    const t = {scale: 0.7, offsetX: 0.1, offsetY: 0.2};
    const big = backgroundRect(3000, 4000, 1200, 2176, t);
    const small = backgroundRect(3000, 4000, 300, 544, t);
    expect(small.x / 300).toBeCloseTo(big.x / 1200);
    expect(small.y / 544).toBeCloseTo(big.y / 2176);
    expect(small.width / 300).toBeCloseTo(big.width / 1200);
  });

  it('줄이면 빈 곳이 생긴다', () => {
    const rect = backgroundRect(3000, 4000, 1200, 2176, {
      ...DEFAULT_BACKGROUND_TRANSFORM,
      scale: 0.5,
    });
    expect(coversCanvas(rect, 1200, 2176)).toBe(false);
  });
});

describe('clampBackgroundTransform', () => {
  it('배율을 범위 안으로 묶는다', () => {
    const tiny = clampBackgroundTransform(
      {scale: 0.01, offsetX: 0, offsetY: 0},
      3000,
      4000,
      1200,
      2176,
    );
    expect(tiny.scale).toBe(MIN_BACKGROUND_SCALE);
    const huge = clampBackgroundTransform(
      {scale: 99, offsetX: 0, offsetY: 0},
      3000,
      4000,
      1200,
      2176,
    );
    expect(huge.scale).toBe(MAX_BACKGROUND_SCALE);
  });

  it('사진이 캔버스 밖으로 다 나가지 않게 위치를 묶는다', () => {
    const t = clampBackgroundTransform(
      {scale: 0.5, offsetX: 5, offsetY: -5},
      3000,
      4000,
      1200,
      2176,
    );
    const rect = backgroundRect(3000, 4000, 1200, 2176, t);
    expect(rect.x).toBeLessThan(1200);
    expect(rect.y + rect.height).toBeGreaterThan(0);
  });
});

describe('zoomBackgroundTransform', () => {
  it('초점이 사진 위 같은 자리에 머문다', () => {
    const before = {scale: 1, offsetX: 0.1, offsetY: -0.05};
    const after = zoomBackgroundTransform(before, 2, 0.3, 0.6);
    const point = (t: typeof before) => {
      const rect = backgroundRect(3000, 4000, 1200, 2176, t);
      return {
        u: (0.3 * 1200 - rect.x) / rect.width,
        v: (0.6 * 2176 - rect.y) / rect.height,
      };
    };
    expect(point(after).u).toBeCloseTo(point(before).u);
    expect(point(after).v).toBeCloseTo(point(before).v);
  });
});

describe('averageColorHex', () => {
  it('평균색을 낸다', () => {
    const pixels = [255, 0, 0, 255, 0, 0, 255, 255];
    expect(averageColorHex(pixels)).toBe('#800080');
  });

  it('투명한 픽셀은 치지 않는다', () => {
    const pixels = [255, 255, 255, 0, 0, 128, 0, 255];
    expect(averageColorHex(pixels)).toBe('#008000');
  });

  it('다 투명하면 null', () => {
    expect(averageColorHex([1, 2, 3, 0])).toBeNull();
  });
});
