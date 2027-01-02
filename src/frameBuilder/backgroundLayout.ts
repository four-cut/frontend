/**
 * 배경 사진을 캔버스 어디에, 얼마나 크게 둘지.
 *
 * 편집 화면(작은 캔버스)과 저장·합성(EXPORT_WIDTH 캔버스)이 같은 결과를
 * 내야 하므로, 값은 모두 캔버스 크기에 대한 비율로 둔다.
 *
 * - scale: 캔버스를 꽉 채우는 크기(cover)에 대한 배율. 1 이면 지금까지처럼
 *   꽉 채우고, 1 보다 작으면 빈 곳이 생긴다.
 * - offsetX/offsetY: 사진 가운데가 캔버스 가운데에서 벗어난 정도. 캔버스
 *   폭·높이에 대한 비율이다.
 *
 * 값이 없던 예전 프레임은 DEFAULT_BACKGROUND_TRANSFORM 으로 읽혀서 예전처럼
 * 가운데를 꽉 채운다.
 */
export type BackgroundTransform = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

/**
 * 사진을 줄여서 생긴 빈 곳을 채우는 방법.
 * - edge: 사진 가장자리 색을 바깥으로 이어 붙이고 살짝 흐리게 한다.
 * - average: 사진 전체의 평균색 한 가지로 채운다.
 * - color: 채우지 않는다. 배경색이 그대로 보인다.
 */
export type BackgroundFill = 'edge' | 'average' | 'color';

export const BACKGROUND_FILLS: readonly BackgroundFill[] = [
  'edge',
  'average',
  'color',
];

export const DEFAULT_BACKGROUND_TRANSFORM: BackgroundTransform = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
};

export const DEFAULT_BACKGROUND_FILL: BackgroundFill = 'edge';

export const MIN_BACKGROUND_SCALE = 0.3;
export const MAX_BACKGROUND_SCALE = 4;

/** 사진이 캔버스 밖으로 다 빠져나가 사라지지 않게 남겨 둘 몫 (캔버스 대비). */
const KEEP_VISIBLE_RATIO = 0.15;

export type Rect = {x: number; y: number; width: number; height: number};

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/** 사진이 캔버스 위에서 차지하는 사각형. 캔버스 밖으로 나갈 수 있다. */
export function backgroundRect(
  imageWidth: number,
  imageHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  transform: BackgroundTransform = DEFAULT_BACKGROUND_TRANSFORM,
): Rect {
  const cover = Math.max(canvasWidth / imageWidth, canvasHeight / imageHeight);
  const scale = cover * transform.scale;
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  const centerX = canvasWidth / 2 + transform.offsetX * canvasWidth;
  const centerY = canvasHeight / 2 + transform.offsetY * canvasHeight;
  return {x: centerX - width / 2, y: centerY - height / 2, width, height};
}

/**
 * 배율은 정해 둔 범위 안으로, 위치는 사진이 캔버스에 조금이라도 남도록
 * 묶는다. 끌다가 사진을 놓쳐 다시 못 잡는 일을 막는다.
 */
export function clampBackgroundTransform(
  transform: BackgroundTransform,
  imageWidth: number,
  imageHeight: number,
  canvasWidth: number,
  canvasHeight: number,
): BackgroundTransform {
  const scale = clamp(
    transform.scale,
    MIN_BACKGROUND_SCALE,
    MAX_BACKGROUND_SCALE,
  );
  const rect = backgroundRect(imageWidth, imageHeight, canvasWidth, canvasHeight, {
    scale,
    offsetX: 0,
    offsetY: 0,
  });
  const maxX =
    (rect.width / 2 + canvasWidth / 2 - KEEP_VISIBLE_RATIO * canvasWidth) /
    canvasWidth;
  const maxY =
    (rect.height / 2 + canvasHeight / 2 - KEEP_VISIBLE_RATIO * canvasHeight) /
    canvasHeight;
  return {
    scale,
    offsetX: clamp(transform.offsetX, -maxX, maxX),
    offsetY: clamp(transform.offsetY, -maxY, maxY),
  };
}

/**
 * 배율을 바꾸되 캔버스의 한 점(두 손가락 사이 등)이 사진 위 같은 자리에
 * 머물게 위치도 함께 옮긴다. focusX/focusY 는 캔버스 비율(0~1).
 */
export function zoomBackgroundTransform(
  transform: BackgroundTransform,
  nextScale: number,
  focusX = 0.5,
  focusY = 0.5,
): BackgroundTransform {
  const ratio = nextScale / transform.scale;
  // 사진 가운데 → 초점까지의 거리가 배율만큼 늘거나 준다.
  const centerX = 0.5 + transform.offsetX;
  const centerY = 0.5 + transform.offsetY;
  return {
    scale: nextScale,
    offsetX: focusX + (centerX - focusX) * ratio - 0.5,
    offsetY: focusY + (centerY - focusY) * ratio - 0.5,
  };
}

/** 사진이 캔버스를 빈틈없이 덮는지. 덮으면 빈 곳 채우기는 할 일이 없다. */
export function coversCanvas(
  rect: Rect,
  canvasWidth: number,
  canvasHeight: number,
): boolean {
  const eps = 0.5;
  return (
    rect.x <= eps &&
    rect.y <= eps &&
    rect.x + rect.width >= canvasWidth - eps &&
    rect.y + rect.height >= canvasHeight - eps
  );
}

/**
 * RGBA(알파 곱하지 않은 값) 픽셀들의 평균색을 #RRGGBB 로 돌려준다.
 * 투명한 픽셀은 덜 친다. 다 투명하면 null.
 */
export function averageColorHex(
  pixels: ArrayLike<number>,
  isFloat = false,
): string | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let weight = 0;
  const unit = isFloat ? 1 : 255;
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    const alpha = pixels[index + 3] / unit;
    r += (pixels[index] / unit) * alpha;
    g += (pixels[index + 1] / unit) * alpha;
    b += (pixels[index + 2] / unit) * alpha;
    weight += alpha;
  }
  if (weight === 0) {
    return null;
  }
  const hex = (value: number) =>
    Math.round(clamp(value / weight, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase();
}
