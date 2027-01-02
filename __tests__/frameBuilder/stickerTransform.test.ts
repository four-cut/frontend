import {
  angleDeltaDegrees,
  normalizeDegrees,
  resizeSticker,
  snapRotation,
  STICKER_WIDTH_RATIO_MAX,
  STICKER_WIDTH_RATIO_MIN,
  transformSticker,
} from '../../src/frameBuilder/stickerTransform';

const W = 300;
const H = 544;
const start = {xRatio: 0.3, yRatio: 0.3, widthRatio: 0.4, rotation: 0};
const center = (p: typeof start, aspect: number) => ({
  x: p.xRatio * W + (p.widthRatio * W) / 2,
  y: p.yRatio * H + (p.widthRatio * W) / aspect / 2,
});

describe('normalizeDegrees', () => {
  it('-180 초과 180 이하로 맞춘다', () => {
    expect(normalizeDegrees(190)).toBe(-170);
    expect(normalizeDegrees(-190)).toBe(170);
    expect(normalizeDegrees(540)).toBe(180);
    expect(normalizeDegrees(-180)).toBe(180);
  });
});

describe('snapRotation', () => {
  it('직각 근처는 직각으로 붙인다', () => {
    expect(snapRotation(2)).toBe(0);
    expect(snapRotation(88.5)).toBe(90);
    expect(snapRotation(-178)).toBe(180);
  });

  it('그 밖은 그대로 둔다', () => {
    expect(snapRotation(17)).toBe(17);
    expect(snapRotation(-45)).toBe(-45);
  });
});

describe('angleDeltaDegrees', () => {
  it('한 바퀴를 넘는 방향 차이도 짧은 쪽으로 잰다', () => {
    expect(angleDeltaDegrees(Math.PI * 0.95, -Math.PI * 0.95)).toBeCloseTo(18);
  });
});

describe('transformSticker', () => {
  it('키워도 가운데는 그대로다', () => {
    const next = transformSticker(start, 1.5, W, H, {
      scale: 1.5,
      rotation: 0,
      dx: 0,
      dy: 0,
    });
    expect(next.widthRatio).toBeCloseTo(0.6);
    expect(center(next, 1.5).x).toBeCloseTo(center(start, 1.5).x);
    expect(center(next, 1.5).y).toBeCloseTo(center(start, 1.5).y);
  });

  it('손가락 가운데를 따라 움직이고 각도를 더한다', () => {
    const next = transformSticker(start, 1, W, H, {
      scale: 1,
      rotation: 30,
      dx: 20,
      dy: -10,
    });
    expect(next.rotation).toBe(30);
    expect(center(next, 1).x).toBeCloseTo(center(start, 1).x + 20);
    expect(center(next, 1).y).toBeCloseTo(center(start, 1).y - 10);
  });

  it('크기를 범위 안으로 묶는다', () => {
    const big = transformSticker(start, 1, W, H, {
      scale: 100,
      rotation: 0,
      dx: 0,
      dy: 0,
    });
    expect(big.widthRatio).toBe(STICKER_WIDTH_RATIO_MAX);
    const small = transformSticker(start, 1, W, H, {
      scale: 0.001,
      rotation: 0,
      dx: 0,
      dy: 0,
    });
    expect(small.widthRatio).toBe(STICKER_WIDTH_RATIO_MIN);
  });

  it('가운데가 캔버스 밖으로 나가지 않는다', () => {
    const next = transformSticker(start, 1, W, H, {
      scale: 1,
      rotation: 0,
      dx: 5000,
      dy: -5000,
    });
    expect(center(next, 1).x).toBeCloseTo(W);
    expect(center(next, 1).y).toBeCloseTo(0);
  });
});

describe('resizeSticker', () => {
  it('버튼으로 키워도 각도와 가운데는 유지한다', () => {
    const turned = {...start, rotation: 40};
    const next = resizeSticker(turned, 1, W, H, 0.5);
    expect(next.widthRatio).toBeCloseTo(0.5);
    expect(next.rotation).toBe(40);
    expect(center(next, 1).x).toBeCloseTo(center(turned, 1).x);
  });
});
