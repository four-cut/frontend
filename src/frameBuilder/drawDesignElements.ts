import {Image} from 'react-native';
import {
  AlphaType,
  ClipOp,
  ColorType,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkTypeface,
} from '@shopify/react-native-skia';
import {drawImageSmooth} from '../capture/drawImageSmooth';

import type {SlotRect} from '../capture/stripLayout';
import {colors} from '../theme';
import {
  averageColorHex,
  backgroundRect,
  coversCanvas,
  DEFAULT_BACKGROUND_FILL,
  DEFAULT_BACKGROUND_TRANSFORM,
  type BackgroundFill,
  type BackgroundTransform,
} from './backgroundLayout';
import {
  splitTextRuns,
  TEXT_FONT_FILES,
  type TextFontFamily,
} from './textFonts';
import type {StickerElement, TextElement} from './types';

// Skia의 FontMgr.System()이 노출하는 시스템 폰트 목록(33개)엔 한글이 포함된
// 패밀리가 하나도 없어서(sans-serif 등은 전부 라틴 전용) 텍스트가 두부(tofu)
// 박스로만 그려진다. 앱에 번들된 서체 파일을 직접 읽어 쓴다. 어느 글자를 어느
// 서체로 그릴지는 편집 화면과 똑같이 textFonts 가 정한다.
const typefaceCache = new Map<TextFontFamily, Promise<SkTypeface | null>>();

function loadTypeface(family: TextFontFamily): Promise<SkTypeface | null> {
  let cached = typefaceCache.get(family);
  if (!cached) {
    cached = (async () => {
      const uri = Image.resolveAssetSource(TEXT_FONT_FILES[family])!.uri;
      const data = await Skia.Data.fromURI(uri);
      return Skia.Typeface.MakeFreeTypeFaceFromData(data);
    })();
    // 실패를 붙잡고 있으면 다음 저장 때도 계속 서체 없이 그려진다.
    cached.catch(() => typefaceCache.delete(family));
    typefaceCache.set(family, cached);
  }
  return cached;
}

/** 사진별 평균색. 같은 사진을 편집 중에 여러 번 그리므로 한 번만 잰다. */
const averageColorCache = new WeakMap<SkImage, string | null>();

/** 사진을 16×16 으로 줄여 평균색을 잰다. 밉맵으로 줄여서 고루 섞인다. */
function averageColorOf(image: SkImage): string | null {
  if (averageColorCache.has(image)) {
    return averageColorCache.get(image) ?? null;
  }
  let hex: string | null = null;
  const size = 16;
  const surface = Skia.Surface.Make(size, size);
  if (surface) {
    drawImageSmooth(
      surface.getCanvas(),
      image,
      Skia.XYWHRect(0, 0, image.width(), image.height()),
      Skia.XYWHRect(0, 0, size, size),
    );
    const snapshot = surface.makeImageSnapshot();
    const pixels = snapshot.readPixels(0, 0, {
      width: size,
      height: size,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });
    if (pixels) {
      hex = averageColorHex(pixels, pixels instanceof Float32Array);
    }
  }
  averageColorCache.set(image, hex);
  return hex;
}

/**
 * 배경 사진을 그린다. 편집 화면(Picture 로 녹화)과 저장·합성이 이 함수
 * 하나를 같이 써서, 보이는 대로 저장된다.
 *
 * 사진을 줄여 빈 곳이 생기면 fill 에 따라 먼저 채운다.
 * - edge: 사진을 가장자리 늘리기(clamp)로 캔버스 전체에 한 번 깔고 흐리게
 *   한다. 사진 가장자리 색이 바깥으로 자연스럽게 이어진다.
 * - average: 사진 평균색 한 가지로 칠한다.
 * - color: 아무것도 안 한다. 미리 칠해 둔 배경색이 보인다.
 */
export function paintBackgroundImage(
  canvas: SkCanvas,
  canvasWidth: number,
  canvasHeight: number,
  image: SkImage,
  transform: BackgroundTransform = DEFAULT_BACKGROUND_TRANSFORM,
  fill: BackgroundFill = DEFAULT_BACKGROUND_FILL,
): void {
  const imageWidth = image.width();
  const imageHeight = image.height();
  const rect = backgroundRect(
    imageWidth,
    imageHeight,
    canvasWidth,
    canvasHeight,
    transform,
  );
  const full = Skia.XYWHRect(0, 0, canvasWidth, canvasHeight);

  if (!coversCanvas(rect, canvasWidth, canvasHeight)) {
    if (fill === 'edge') {
      // translate 가 앞에 곱해지므로 점은 "크기 조절 → 이동" 순으로 옮겨진다.
      const matrix = Skia.Matrix()
        .translate(rect.x, rect.y)
        .scale(rect.width / imageWidth, rect.height / imageHeight);
      const paint = Skia.Paint();
      paint.setShader(
        image.makeShaderOptions(
          TileMode.Clamp,
          TileMode.Clamp,
          FilterMode.Linear,
          MipmapMode.Linear,
          matrix,
        ),
      );
      // 가장자리 한 줄을 늘린 것이라 그대로면 줄무늬가 보인다. 흐리게 펴 준다.
      const sigma = canvasWidth * 0.025;
      paint.setImageFilter(
        Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null),
      );
      canvas.drawRect(full, paint);
    } else if (fill === 'average') {
      const hex = averageColorOf(image);
      if (hex) {
        const paint = Skia.Paint();
        paint.setColor(Skia.Color(hex));
        canvas.drawRect(full, paint);
      }
    }
  }

  // 배경 사진도 촬영본처럼 크게 줄여 그리므로 같은 방식으로 부드럽게 줄인다.
  canvas.save();
  canvas.clipRect(full, ClipOp.Intersect, true);
  drawImageSmooth(
    canvas,
    image,
    Skia.XYWHRect(0, 0, imageWidth, imageHeight),
    Skia.XYWHRect(rect.x, rect.y, rect.width, rect.height),
  );
  canvas.restore();
}

/** 파일에서 배경 사진을 읽어 그린다 (저장·합성용). */
export async function drawBackgroundImage(
  canvas: SkCanvas,
  canvasWidth: number,
  canvasHeight: number,
  uri: string,
  transform?: BackgroundTransform | null,
  fill?: BackgroundFill,
): Promise<void> {
  const data = await Skia.Data.fromURI(uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) {
    return;
  }
  paintBackgroundImage(
    canvas,
    canvasWidth,
    canvasHeight,
    image,
    transform ?? DEFAULT_BACKGROUND_TRANSFORM,
    fill ?? DEFAULT_BACKGROUND_FILL,
  );
  image.dispose();
}

/**
 * 실제 촬영본은 항상 슬롯 자리를 완전히 덮으므로, 편집 중 미리보기에서도
 * 그 자리를 슬롯색으로 가려야 배경이 사진에 가려질지 아닐지 헷갈리지
 * 않는다. 스티커·텍스트는 사진 위에 오므로 이 다음에 그린다.
 * composeStrip에서 사진을 그리는 자리와 정확히 같다.
 */
export function drawSlotMasks(canvas: SkCanvas, slots: SlotRect[]): void {
  const paint = Skia.Paint();
  paint.setColor(Skia.Color(colors.slot));
  for (const slot of slots) {
    canvas.drawRect(
      Skia.XYWHRect(slot.x, slot.y, slot.width, slot.height),
      paint,
    );
  }
}

/**
 * 프레임 만들기(renderFrameDesign)와 실제 합성(composeStrip)이 같은 로직으로
 * 스티커·텍스트를 그리게 하려고 뽑아냈다 — 둘 중 하나만 고치고 나머지를
 * 잊어버리는 사고를 막는다.
 */
export async function drawStickerElements(
  canvas: SkCanvas,
  canvasWidth: number,
  canvasHeight: number,
  stickers: StickerElement[],
): Promise<void> {
  for (const sticker of stickers) {
    const data = await Skia.Data.fromURI(sticker.uri);
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) {
      continue;
    }
    const width = sticker.widthRatio * canvasWidth;
    const height = width / sticker.aspectRatio;
    const x = sticker.xRatio * canvasWidth;
    const y = sticker.yRatio * canvasHeight;
    // 편집 화면(RN transform rotate)과 같이 스티커 가운데를 축으로 돌린다.
    canvas.save();
    if (sticker.rotation) {
      canvas.rotate(sticker.rotation, x + width / 2, y + height / 2);
    }
    drawImageSmooth(
      canvas,
      image,
      Skia.XYWHRect(0, 0, image.width(), image.height()),
      Skia.XYWHRect(x, y, width, height),
    );
    canvas.restore();
    image.dispose();
  }
}

/**
 * 텍스트를 편집 화면과 같은 서체·같은 자리에 그린다.
 *
 * (xRatio, yRatio)는 편집 화면에서 글자 상자의 왼쪽 위다. drawText 는 y 를
 * 글자의 기준선(밑줄 자리)으로 받아서, 저장하면 글자가 한 줄 높이만큼 위로
 * 올라가 있었다. Paragraph 는 줄의 맨 위를 기준으로 그리고 RN Text 처럼
 * 글자 사이 간격(커닝)도 적용해서, 편집 화면과 같은 자리·같은 폭으로 나온다.
 */
export async function drawTextElements(
  canvas: SkCanvas,
  canvasWidth: number,
  canvasHeight: number,
  textElements: TextElement[],
): Promise<void> {
  const runsByElement = textElements.map(element =>
    splitTextRuns(element.content, element.fontWeight, element.font),
  );

  // 쓰이는 서체만 읽는다 — 한 글자도 안 쓰는 서체를 3MB씩 읽을 이유가 없다.
  const families = [
    ...new Set(runsByElement.flat().map(run => run.fontFamily)),
  ];
  const provider = Skia.TypefaceFontProvider.Make();
  await Promise.all(
    families.map(async family => {
      const typeface = await loadTypeface(family);
      if (typeface) {
        provider.registerFont(typeface, family);
      }
    }),
  );

  textElements.forEach((element, index) => {
    const builder = Skia.ParagraphBuilder.Make({}, provider);
    for (const run of runsByElement[index]) {
      builder.pushStyle({
        color: Skia.Color(element.color),
        fontSize: element.fontSize,
        fontFamilies: [run.fontFamily],
      });
      builder.addText(run.text);
      builder.pop();
    }
    const paragraph = builder.build();
    // 한 줄짜리라 줄바꿈이 일어나지 않게 폭을 넉넉히 준다.
    paragraph.layout(canvasWidth * 10);
    paragraph.paint(
      canvas,
      element.xRatio * canvasWidth,
      element.yRatio * canvasHeight,
    );
  });
}
