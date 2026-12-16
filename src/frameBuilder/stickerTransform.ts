/**
 * 스티커를 두 손가락으로 키우고 돌릴 때의 계산.
 *
 * 스티커 위치(xRatio/yRatio)는 회전하기 전 사각형의 왼쪽 위이고, 회전은 그
 * 사각형의 가운데를 축으로 한다. 편집 화면(RN transform rotate)과 저장
 * (Skia canvas.rotate)이 모두 가운데를 축으로 돌리므로 둘이 같아진다.
 */

export type StickerPose = {
  xRatio: number;
  yRatio: number;
  /** 캔버스 폭 대비 스티커 폭 비율. */
  widthRatio: number;
  /** 시계 방향 각도(도). -180 초과 180 이하. */
  rotation: number;
};

export const STICKER_WIDTH_RATIO_MIN = 0.08;
export const STICKER_WIDTH_RATIO_MAX = 1.2;

/** 0·90·180·270도에서 이 각도 안이면 딱 맞춰 붙인다. 반듯하게 놓기 쉽게. */
const SNAP_DEGREES = 3;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/** 각도를 -180 초과 180 이하로 맞춘다. */
export function normalizeDegrees(degrees: number): number {
  let value = degrees % 360;
  if (value > 180) {
    value -= 360;
  } else if (value <= -180) {
    value += 360;
  }
  return value;
}

/** 직각 근처면 직각으로 붙인다. */
export function snapRotation(degrees: number): number {
  const normalized = normalizeDegrees(degrees);
  const nearest = Math.round(normalized / 90) * 90;
  return Math.abs(normalized - nearest) <= SNAP_DEGREES
    ? normalizeDegrees(nearest)
    : normalized;
}

/** 두 손가락 사이 방향 변화(라디안 차)를 -180~180도로 바꾼다. */
export function angleDeltaDegrees(from: number, to: number): number {
  return normalizeDegrees(((to - from) * 180) / Math.PI);
}

/**
 * 두 손가락 제스처 한 번의 결과.
 *
 * - scale: 손가락 사이 거리의 배율
 * - rotation: 손가락 방향이 돈 각도(도)
 * - dx/dy: 두 손가락 가운데가 움직인 거리(px)
 *
 * 스티커 가운데가 손가락 가운데를 따라가고, 크기·각도는 그 가운데를 축으로
 * 바뀐다.
 */
export function transformSticker(
  start: StickerPose,
  aspectRatio: number,
  canvasWidth: number,
  canvasHeight: number,
  gesture: {scale: number; rotation: number; dx: number; dy: number},
): StickerPose {
  const startWidth = start.widthRatio * canvasWidth;
  const startHeight = startWidth / aspectRatio;
  const centerX = start.xRatio * canvasWidth + startWidth / 2 + gesture.dx;
  const centerY = start.yRatio * canvasHeight + startHeight / 2 + gesture.dy;

  const widthRatio = clamp(
    start.widthRatio * gesture.scale,
    STICKER_WIDTH_RATIO_MIN,
    STICKER_WIDTH_RATIO_MAX,
  );
  const width = widthRatio * canvasWidth;
  const height = width / aspectRatio;

  // 가운데는 캔버스 안에 둔다 — 밖으로 다 나가면 다시 잡을 수 없다.
  const clampedX = clamp(centerX, 0, canvasWidth);
  const clampedY = clamp(centerY, 0, canvasHeight);

  return {
    xRatio: (clampedX - width / 2) / canvasWidth,
    yRatio: (clampedY - height / 2) / canvasHeight,
    widthRatio,
    rotation: snapRotation(start.rotation + gesture.rotation),
  };
}

/**
 * 툴바 버튼으로 크기만 바꿀 때. 가운데를 그대로 두고 키우거나 줄인다.
 */
export function resizeSticker(
  start: StickerPose,
  aspectRatio: number,
  canvasWidth: number,
  canvasHeight: number,
  widthRatio: number,
): StickerPose {
  return transformSticker(start, aspectRatio, canvasWidth, canvasHeight, {
    scale: widthRatio / start.widthRatio,
    rotation: 0,
    dx: 0,
    dy: 0,
  });
}
