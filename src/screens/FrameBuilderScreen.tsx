import React, {useEffect, useRef, useState} from 'react';
import {
  Alert,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import {Text, TextInput} from '../components/AppText';
import {useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Canvas, Path} from '@shopify/react-native-skia';

import {saveLocalFrame} from '../api/frames';
import AlbumPickerSheet, {
  type StickerPick,
} from '../frameBuilder/AlbumPickerSheet';
import {images} from '../assets';
import BackButton from '../components/BackButton';
import {useT} from '../i18n';
import PrimaryButton from '../components/PrimaryButton';
import {
  DEFAULT_STICKERS,
  resolveStickerUri,
  type DefaultSticker,
} from '../frameBuilder/defaultStickers';
import {
  BackgroundGestureLayer,
  BackgroundLayer,
} from '../frameBuilder/BackgroundLayer';
import {
  BACKGROUND_FILLS,
  clampBackgroundTransform,
  DEFAULT_BACKGROUND_FILL,
  DEFAULT_BACKGROUND_TRANSFORM,
  zoomBackgroundTransform,
  type BackgroundFill,
  type BackgroundTransform,
} from '../frameBuilder/backgroundLayout';
import {
  angleDeltaDegrees,
  resizeSticker,
  snapRotation,
  STICKER_WIDTH_RATIO_MAX,
  STICKER_WIDTH_RATIO_MIN,
  transformSticker,
  type StickerPose,
} from '../frameBuilder/stickerTransform';
import FrameNameDialog from '../frameBuilder/FrameNameDialog';
import {PALETTE} from '../frameBuilder/palette';
import {renderFrameDesign} from '../frameBuilder/renderFrameDesign';
import {
  GANPAN_FAMILY,
  normalizeWeight,
  splitTextRuns,
  TEXT_WEIGHTS,
} from '../frameBuilder/textFonts';
import type {StickerElement, TextElement} from '../frameBuilder/types';
import {
  computeSlotRects,
  STRIP_ASPECT,
  stripGeometry,
} from '../capture/stripLayout';
import type {CaptureLayout} from '../state/CaptureSessionContext';
import type {RootNavigation} from '../navigation/types';
import {colors, fonts} from '../theme';

/** 화면에 그리는 캔버스 폭. 실제 인쇄 해상도는 renderFrameDesign이 따로 맞춘다. */
const CANVAS_WIDTH_RATIO = 0.82;

/**
 * 색상 선택 바텀시트가 차지하는 높이 비율. 배경·글자색을 고를 때 시트가
 * 화면을 너무 많이 가리면 색 비교가 어려워서, 화면 하단 1/3로 제한하고
 * 캔버스를 나머지 2/3에 맞춰 축소해 항상 보이게 한다.
 */
const COLOR_SHEET_HEIGHT_RATIO = 1 / 3;
/** 배경 사진 − + 버튼 한 번에 바뀌는 배율. */
const BACKGROUND_ZOOM_STEP = 1.15;

/** 텍스트·스티커를 캔버스 밖으로 끌 때, 네 방향 모두 이만큼(px)까지만 나가게 한다. */
const DRAG_OVERFLOW_PX = 24;
/** 텍스트 상자의 테두리(1) + 여백(2). styles.textDraggable 과 맞춘다. */
const TEXT_BOX_INSET = 3;


/** 24×24 기준 선 아이콘 경로. 아이콘 라이브러리 없이 Skia로 그린다. */
const ICON_PATHS = {
  text: 'M5 6h14M12 6v13',
  sticker:
    'M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6l-7 7H7a3 3 0 0 1-3-3zM13 20v-4a3 3 0 0 1 3-3h4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3',
};

const DANGER = '#D8342B';

/** 세로형·가로형 세그먼트의 바탕. 화면 바탕(background)보다 한 단계 진하다. */
const SEGMENT_TRACK = '#E4E6EA';

function LineIcon({
  path,
  size = 22,
  color = colors.textPrimary,
}: {
  path: string;
  size?: number;
  color?: string;
}) {
  return (
    <View pointerEvents="none">
      <Canvas style={{width: size, height: size}}>
        <Path
          path={path}
          style="stroke"
          strokeWidth={2}
          strokeCap="round"
          strokeJoin="round"
          color={color}
          transform={[{scale: size / 24}]}
        />
      </Canvas>
    </View>
  );
}

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

/**
 * 실제로 올라온 키보드 높이(px)를 추적한다. Modal 안에서는
 * KeyboardAvoidingView의 자동 계산이 잘 안 맞는다 — "height" 방식은 이미
 * 작게 줄여둔 시트 높이에서 키보드 높이를 빼려다 음수가 나와 시트가 통째로
 * 사라졌었다. 대신 실측한 키보드 높이만큼 시트를 직접 marginBottom으로
 * 밀어올린다.
 */
function useKeyboardHeight(): number {
  const [height, setHeight] = React.useState(0);
  React.useEffect(() => {
    const showEvent =
      Platform.OS === 'android' ? 'keyboardDidShow' : 'keyboardWillShow';
    const hideEvent =
      Platform.OS === 'android' ? 'keyboardDidHide' : 'keyboardWillHide';
    const showSub = Keyboard.addListener(showEvent, event =>
      setHeight(event.endCoordinates.height),
    );
    const hideSub = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  return height;
}

/**
 * 안드로이드 EditText는 터치가 시작되면 텍스트 선택 드래그를 위해
 * 부모의 스크롤 가로채기를 스스로 막아버린다
 * (requestDisallowInterceptTouchEvent) — 시트를 스크롤하려고 숫자·색상
 * 코드 입력칸 위에서 손가락을 쓸어도 입력칸이 그 터치를 통째로 잡고
 * 안 놔줘서 스크롤이 안 먹고, 포커스가 잡혔다 풀렸다 하며 키보드가
 * 뜨려다 마는 게 반복돼 화면이 위아래로 움찔거린다. 이 값들은 커서로
 * 정교하게 편집할 일이 없는 짧은 숫자·코드라 드래그 편집 자체가 필요 없다.
 *
 * TextInput에 pointerEvents="none"만 주는 건 안드로이드에서 잘 안 먹는다
 * (EditText가 그 설정과 무관하게 터치를 직접 받아버린다) — 대신 투명한
 * Pressable을 TextInput "위"에 절대 위치로 완전히 덮어서, 터치가 물리적으로
 * EditText에 닿을 일 자체를 없앤다. 이 Pressable은 스와치 버튼과 똑같이
 * 평범한 Pressable이라 부모의 스크롤 가로채기를 막지 않는다.
 */
function TapToFocusInput({
  inputRef,
  style,
  ...rest
}: React.ComponentProps<typeof TextInput> & {
  inputRef: React.RefObject<React.ElementRef<typeof TextInput> | null>;
}) {
  return (
    <View style={styles.tapToFocusWrapper}>
      <TextInput ref={inputRef} style={style} {...rest} />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => inputRef.current?.focus()}
      />
    </View>
  );
}

function makeId() {
  return `text_${Date.now()}_${Math.round(Math.random() * 1000)}`;
}

type Rgb = {r: number; g: number; b: number};

function clamp255(value: number) {
  return Math.round(clamp(value, 0, 255));
}

/** "#RGB", "#RRGGBB", 앞의 #이 없어도 받는다. 형식이 아니면 null. */
function hexToRgb(hex: string): Rgb | null {
  const trimmed = hex.trim().replace(/^#/, '');
  const expanded =
    trimmed.length === 3
      ? trimmed
          .split('')
          .map(ch => ch + ch)
          .join('')
      : trimmed;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    return null;
  }
  const n = parseInt(expanded, 16);
  return {r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255};
}

function rgbToHex({r, g, b}: Rgb): string {
  const toHex = (n: number) => clamp255(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

const CHANNEL_LABEL: Record<keyof Rgb, string> = {r: 'R', g: 'G', b: 'B'};
const CHANNEL_TINT: Record<keyof Rgb, string> = {
  r: '#E8543E',
  g: '#3F7D5C',
  b: '#2F6FA6',
};

/**
 * SR-09 프레임 만들기.
 *
 * 배경 색상과 텍스트(색상·크기·굵기)를 편집해서 완료하면 로컬 프레임
 * 목록에 새 프레임으로 추가된다 — 다음부터 레이아웃 선택 화면에서 고를 수 있다.
 * 스티커·사진 배치 편집은 여기 범위가 아니다.
 */
export default function FrameBuilderScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<RootNavigation>();
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();

  const [layout, setLayout] = useState<CaptureLayout>('portrait');
  const [backgroundColor, setBackgroundColor] = useState<string>(colors.white);
  const [backgroundImageUri, setBackgroundImageUri] = useState<string | null>(
    null,
  );
  const [textElements, setTextElements] = useState<TextElement[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stickerElements, setStickerElements] = useState<StickerElement[]>([]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(
    null,
  );
  const [backgroundTransform, setBackgroundTransform] =
    useState<BackgroundTransform>(DEFAULT_BACKGROUND_TRANSFORM);
  const [backgroundFill, setBackgroundFill] = useState<BackgroundFill>(
    DEFAULT_BACKGROUND_FILL,
  );
  /** 배경 사진 원본 크기. 읽기 전에는 끌기·확대 범위를 묶을 수 없다. */
  const [backgroundImageSize, setBackgroundImageSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  /** 배경 사진을 끌고 키우는 중인지. 그동안 스티커·글자는 손에 안 잡힌다. */
  const [backgroundEditing, setBackgroundEditing] = useState(false);
  const [backgroundPickerOpen, setBackgroundPickerOpen] = useState(false);
  const [backgroundImagePickerOpen, setBackgroundImagePickerOpen] =
    useState(false);
  const [textColorPickerOpen, setTextColorPickerOpen] = useState(false);
  const [stickerSourceOpen, setStickerSourceOpen] = useState(false);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [nameDialogOpen, setNameDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // 키보드의 완료와 저장 버튼이 거의 동시에 눌리면 handleComplete 가 두 번
  // 불려 같은 프레임이 두 개 저장된다. state 는 다음 렌더까지 안 바뀌어서
  // ref 로 막는다.
  const savingRef = useRef(false);

  // 저장하는 동안에는 이 화면을 떠나지 못하게 한다 (뒤로 버튼·안드로이드
  // 뒤로 가기 모두). 떠나도 저장은 끝까지 가서, 사용자는 취소한 줄 알았는데
  // 프레임이 생겨 있게 된다.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', event => {
        if (savingRef.current) {
          event.preventDefault();
        }
      }),
    [navigation],
  );
  const [canvasArea, setCanvasArea] = useState({width: 0, height: 0});

  // 텍스트 편집 툴바가 뜨면 canvasArea(위아래 여백)가 줄어든다. 폭 기준으로만
  // 캔버스 크기를 잡으면 그 여백보다 캔버스가 커져서 위로는 레이아웃 뱃지를,
  // 아래로는 툴바를 가리며 넘친다 — 실측한 canvasArea 안에 꼭 맞게 축소한다.
  const AREA_MARGIN = 0.96;
  // 색상 시트는 Modal이라 canvasArea 레이아웃에 잡히지 않는다 — 시트가 떠
  // 있으면 화면 하단 1/3만큼을 직접 빼서, 캔버스가 시트에 가려지지 않고
  // 나머지 2/3 안에서 실시간으로 줄어들게 한다.
  const colorSheetOpen = backgroundPickerOpen || textColorPickerOpen;
  const colorSheetHeight = windowHeight * COLOR_SHEET_HEIGHT_RATIO;
  const maxCanvasWidth = windowWidth * CANVAS_WIDTH_RATIO;
  const availableWidth =
    canvasArea.width > 0 ? canvasArea.width * AREA_MARGIN : maxCanvasWidth;
  const rawAvailableHeight =
    canvasArea.height > 0 ? canvasArea.height * AREA_MARGIN : Infinity;
  const availableHeight = colorSheetOpen
    ? Math.max(rawAvailableHeight - colorSheetHeight, 80)
    : rawAvailableHeight;
  let canvasWidth = Math.min(maxCanvasWidth, availableWidth);
  let canvasHeight = canvasWidth * STRIP_ASPECT;
  if (canvasHeight > availableHeight) {
    canvasHeight = availableHeight;
    canvasWidth = canvasHeight / STRIP_ASPECT;
  }
  const selected =
    textElements.find(element => element.id === selectedId) ?? null;
  const selectedSticker =
    stickerElements.find(element => element.id === selectedStickerId) ?? null;

  const deselectAll = () => {
    setSelectedId(null);
    setSelectedStickerId(null);
  };

  const updateSelected = (patch: Partial<TextElement>) => {
    if (!selectedId) {
      return;
    }
    setTextElements(prev =>
      prev.map(element =>
        element.id === selectedId ? {...element, ...patch} : element,
      ),
    );
  };

  const addText = () => {
    const id = makeId();
    setTextElements(prev => [
      ...prev,
      {
        id,
        content: t.frame.text,
        xRatio: 0.5,
        yRatio: 0.5,
        fontSize: 64,
        fontWeight: 700,
        color: colors.textPrimary,
      },
    ]);
    setSelectedStickerId(null);
    setSelectedId(id);
  };

  const removeSelected = () => {
    if (!selectedId) {
      return;
    }
    setTextElements(prev => prev.filter(element => element.id !== selectedId));
    setSelectedId(null);
  };

  const updateSelectedSticker = (patch: Partial<StickerElement>) => {
    if (!selectedStickerId) {
      return;
    }
    setStickerElements(prev =>
      prev.map(element =>
        element.id === selectedStickerId ? {...element, ...patch} : element,
      ),
    );
  };

  const addSticker = (uri: string, aspectRatio: number) => {
    const id = makeId();
    setStickerElements(prev => [
      ...prev,
      {
        id,
        uri,
        // 사진 메타데이터가 없어 비율을 못 구하면 1(정사각형)로 대체한다 —
        // NaN이 새어나가면 이미지 높이가 NaN이 되어 아예 안 그려진다.
        aspectRatio: aspectRatio > 0 ? aspectRatio : 1,
        xRatio: 0.3,
        yRatio: 0.3,
        widthRatio: 0.35,
      },
    ]);
    setSelectedId(null);
    setSelectedStickerId(id);
  };

  const handlePickSticker = ({uri, aspectRatio}: StickerPick) => {
    addSticker(uri, aspectRatio);
    setStickerPickerOpen(false);
  };

  const handlePickDefaultSticker = async (sticker: DefaultSticker) => {
    const uri = await resolveStickerUri(sticker.uri);
    addSticker(uri, sticker.aspectRatio);
    setStickerSourceOpen(false);
  };

  const removeSelectedSticker = () => {
    if (!selectedStickerId) {
      return;
    }
    setStickerElements(prev =>
      prev.filter(element => element.id !== selectedStickerId),
    );
    setSelectedStickerId(null);
  };

  // 새 배경 사진은 꽉 채운 상태에서 시작하고, 바로 위치를 맞출 수 있게
  // 조절 모드로 들어간다.
  const handlePickBackgroundImage = ({uri}: StickerPick) => {
    setBackgroundImageUri(uri);
    setBackgroundTransform(DEFAULT_BACKGROUND_TRANSFORM);
    setBackgroundImageSize(null);
    setBackgroundImagePickerOpen(false);
    deselectAll();
    setBackgroundEditing(true);
  };

  const clearBackgroundImage = () => {
    setBackgroundImageUri(null);
    setBackgroundTransform(DEFAULT_BACKGROUND_TRANSFORM);
    setBackgroundEditing(false);
  };

  const zoomBackground = (factor: number) => {
    const next = zoomBackgroundTransform(
      backgroundTransform,
      backgroundTransform.scale * factor,
    );
    setBackgroundTransform(
      backgroundImageSize
        ? clampBackgroundTransform(
            next,
            backgroundImageSize.width,
            backgroundImageSize.height,
            canvasWidth,
            canvasHeight,
          )
        : next,
    );
  };

  /** 저장·미리보기에 넘길 디자인. 배경 사진이 없으면 위치 값은 버린다. */
  const design = {
    backgroundColor,
    backgroundImageUri,
    backgroundImageTransform: backgroundImageUri ? backgroundTransform : null,
    backgroundFill,
    textElements,
    stickerElements,
  };

  // 완료를 누르면 이름부터 받는다. 이름을 정해야 내 프레임에서 구분된다.
  const handleComplete = async (name: string) => {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    setNameDialogOpen(false);
    setSaving(true);
    try {
      const orientation = layout === 'portrait' ? 'PORTRAIT' : 'LANDSCAPE';
      const previewImageUrl = await renderFrameDesign(layout, design);
      await saveLocalFrame({
        name,
        orientation,
        previewImageUrl,
        design,
      });
      // 저장이 끝났으니 떠나는 것을 막지 않는다. 먼저 풀어야 아래 popTo 가
      // beforeRemove 에 막히지 않는다.
      savingRef.current = false;
      // navigate 로는 FrameBuilder 가 아래에 남아 계속 쌓인다. (LogoSelect 와 같은 이유)
      navigation.popTo('MainTabs', {
        screen: 'Shoot',
        params: {screen: 'Home'},
      });
    } catch {
      Alert.alert(t.frame.saveFailed, t.common.retry);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top}]}>
      <View style={styles.header}>
        {/* 양옆(뒤로·완료) 폭이 달라서 흐름 안에 두면 제목이 한쪽으로 쏠린다 */}
        <Text style={styles.title} pointerEvents="none">
          {t.frame.title}
        </Text>
        <BackButton onPress={() => navigation.goBack()} />
        <PrimaryButton
          label={saving ? t.frame.saving : t.common.done}
          onPress={() => setNameDialogOpen(true)}
          disabled={saving}
          style={styles.completeButton}
          labelStyle={styles.completeButtonLabel}
        />
      </View>

      <View style={styles.layoutToggleRow}>
        <View style={styles.layoutToggle}>
          {(['portrait', 'landscape'] as const).map(option => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{selected: layout === option}}
              accessibilityLabel={
                option === 'portrait'
                  ? t.layoutSelect.portrait
                  : t.layoutSelect.landscape
              }
              onPress={() => setLayout(option)}
              style={[
                styles.layoutSegment,
                layout === option && styles.layoutSegmentActive,
              ]}>
              <Text
                style={[
                  styles.layoutSegmentText,
                  layout === option && styles.layoutSegmentTextActive,
                ]}>
                {option === 'portrait'
                  ? t.layoutSelect.portrait
                  : t.layoutSelect.landscape}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View
        style={[
          styles.canvasArea,
          colorSheetOpen && {paddingBottom: colorSheetHeight},
        ]}
        onLayout={event =>
          setCanvasArea({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }>
        <Pressable
          onPress={deselectAll}
          style={[
            styles.canvas,
            {width: canvasWidth, height: canvasHeight, backgroundColor},
          ]}>
          {backgroundImageUri ? (
            <BackgroundLayer
              uri={backgroundImageUri}
              width={canvasWidth}
              height={canvasHeight}
              transform={backgroundTransform}
              fill={backgroundFill}
              onImageSize={setBackgroundImageSize}
            />
          ) : null}
          <SlotPlaceholders
            layout={layout}
            canvasWidth={canvasWidth}
            translucent={backgroundEditing}
          />
          {stickerElements.map(element => (
            <DraggableSticker
              key={element.id}
              element={element}
              canvasWidth={canvasWidth}
              canvasHeight={canvasHeight}
              selected={element.id === selectedStickerId}
              onSelect={() => {
                setSelectedId(null);
                setSelectedStickerId(element.id);
              }}
              onChange={pose =>
                setStickerElements(prev =>
                  prev.map(item =>
                    item.id === element.id ? {...item, ...pose} : item,
                  ),
                )
              }
            />
          ))}
          {textElements.map(element => (
            <DraggableText
              key={element.id}
              element={element}
              canvasWidth={canvasWidth}
              canvasHeight={canvasHeight}
              selected={element.id === selectedId}
              onSelect={() => {
                setSelectedStickerId(null);
                setSelectedId(element.id);
              }}
              onMove={(xRatio, yRatio) =>
                setTextElements(prev =>
                  prev.map(item =>
                    item.id === element.id ? {...item, xRatio, yRatio} : item,
                  ),
                )
              }
            />
          ))}
          {/* 위치 조절 중에는 캔버스 전체가 배경 사진 손잡이가 된다. */}
          {backgroundEditing && backgroundImageUri ? (
            <BackgroundGestureLayer
              width={canvasWidth}
              height={canvasHeight}
              imageSize={backgroundImageSize}
              transform={backgroundTransform}
              onChange={setBackgroundTransform}
            />
          ) : null}
        </Pressable>
      </View>

      {backgroundEditing ? (
        <BackgroundStyleToolbar
          transform={backgroundTransform}
          fill={backgroundFill}
          insetBottom={insets.bottom}
          onSmaller={() => zoomBackground(1 / BACKGROUND_ZOOM_STEP)}
          onBigger={() => zoomBackground(BACKGROUND_ZOOM_STEP)}
          onFit={() => setBackgroundTransform(DEFAULT_BACKGROUND_TRANSFORM)}
          onChangeFill={setBackgroundFill}
          onDone={() => setBackgroundEditing(false)}
        />
      ) : selected ? (
        <TextStyleToolbar
          element={selected}
          insetBottom={insets.bottom}
          onChangeContent={content => updateSelected({content})}
          onChangeFontSize={fontSize2 => updateSelected({fontSize: fontSize2})}
          onChangeStyle={style => updateSelected(style)}
          onChangeColor={color => updateSelected({color})}
          onOpenColorPicker={() => setTextColorPickerOpen(true)}
          onDelete={removeSelected}
          onDone={() => setSelectedId(null)}
        />
      ) : selectedSticker ? (
        <StickerStyleToolbar
          element={selectedSticker}
          insetBottom={insets.bottom}
          onChangeWidthRatio={widthRatio =>
            updateSelectedSticker(
              resizeSticker(
                stickerPose(selectedSticker),
                selectedSticker.aspectRatio,
                canvasWidth,
                canvasHeight,
                widthRatio,
              ),
            )
          }
          onChangeRotation={rotation => updateSelectedSticker({rotation})}
          onDelete={removeSelectedSticker}
          onDone={() => setSelectedStickerId(null)}
        />
      ) : (
        <View style={[styles.toolbar, {paddingBottom: insets.bottom + 12}]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.frame.text}
            onPress={addText}
            style={({pressed}) => [styles.toolButton, pressed && styles.pressed]}>
            <View style={styles.toolTile}>
              <LineIcon path={ICON_PATHS.text} />
            </View>
            <Text style={styles.toolButtonCaption}>{t.frame.text}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.frame.sticker}
            onPress={() => setStickerSourceOpen(true)}
            style={({pressed}) => [styles.toolButton, pressed && styles.pressed]}>
            <View style={styles.toolTile}>
              <LineIcon path={ICON_PATHS.sticker} />
            </View>
            <Text style={styles.toolButtonCaption}>{t.frame.sticker}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.frame.background}
            onPress={() => setBackgroundPickerOpen(true)}
            style={({pressed}) => [styles.toolButton, pressed && styles.pressed]}>
            <View style={styles.toolTile}>
              <View style={[styles.backgroundDot, {backgroundColor}]} />
            </View>
            <Text style={styles.toolButtonCaption}>{t.frame.background}</Text>
          </Pressable>
        </View>
      )}

      <ColorPickerSheet
        visible={backgroundPickerOpen}
        title={t.frame.background}
        color={backgroundColor}
        insetBottom={insets.bottom}
        onChange={setBackgroundColor}
        onClose={() => setBackgroundPickerOpen(false)}
        onPickImage={() => {
          setBackgroundPickerOpen(false);
          setBackgroundImagePickerOpen(true);
        }}
        hasImage={!!backgroundImageUri}
        onClearImage={clearBackgroundImage}
        onAdjustImage={() => {
          setBackgroundPickerOpen(false);
          deselectAll();
          setBackgroundEditing(true);
        }}
      />

      <ColorPickerSheet
        visible={textColorPickerOpen}
        title={t.frame.textColor}
        color={selected?.color ?? colors.textPrimary}
        insetBottom={insets.bottom}
        onChange={color => updateSelected({color})}
        onClose={() => setTextColorPickerOpen(false)}
      />

      <StickerSourceSheet
        visible={stickerSourceOpen}
        insetBottom={insets.bottom}
        onPickFromGallery={() => {
          setStickerSourceOpen(false);
          setStickerPickerOpen(true);
        }}
        onPickDefault={handlePickDefaultSticker}
        onClose={() => setStickerSourceOpen(false)}
      />


      <AlbumPickerSheet
        visible={stickerPickerOpen}
        insetBottom={insets.bottom}
        onSelect={handlePickSticker}
        onClose={() => setStickerPickerOpen(false)}
      />

      <FrameNameDialog
        visible={nameDialogOpen}
        onCancel={() => setNameDialogOpen(false)}
        onSave={handleComplete}
      />

      <AlbumPickerSheet
        visible={backgroundImagePickerOpen}
        insetBottom={insets.bottom}
        onSelect={handlePickBackgroundImage}
        onClose={() => setBackgroundImagePickerOpen(false)}
        title={t.albumPicker.backgroundTitle}
      />
    </View>
  );
}

/**
 * 실제 촬영본은 이 자리를 항상 완전히 덮는다. composeStrip이 사진을 그리는
 * 자리와 정확히 같은 계산(computeSlotRects)을 써서, 배경 색·사진이 이 자리를
 * 비쳐 보이게 하지 않고 슬롯색으로 가린다 — 편집 중에도 최종 결과물과
 * 똑같이 "어디가 사진이고 어디가 배경인지" 보인다.
 */
function SlotPlaceholders({
  layout,
  canvasWidth,
  translucent = false,
}: {
  layout: CaptureLayout;
  canvasWidth: number;
  /** 배경 사진 위치를 맞추는 동안 비쳐 보이게 해서 가려질 곳을 보여 준다. */
  translucent?: boolean;
}) {
  const geometry = stripGeometry(layout, canvasWidth);
  const slots = computeSlotRects(layout, geometry);

  // 고른 사진이 이 순서(computeSlotRects의 행 우선 순서)대로 들어가므로
  // 위치 이름 대신 번호를 보여준다.
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {slots.map((slot, index) => (
        <View
          key={index}
          style={[
            styles.slot,
            translucent && styles.slotTranslucent,
            {
              left: slot.x,
              top: slot.y,
              width: slot.width,
              height: slot.height,
            },
          ]}>
          <Text style={styles.slotLabel}>{index + 1}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * 프레임 텍스트를 저장 결과(drawTextElements)와 같은 서체로 그린다.
 *
 * 글자마다 서체를 textFonts 가 정한 대로 나눠 그린다. RN 에 맡기면 없는 글자를
 * OS 서체로 바꿔 그려서, 저장 결과와 글자 모양·폭이 달라진다.
 *
 * AppText 의 Text 가 아니라 RN Text 를 쓴다. AppText 는 앱 언어가 일본어면
 * fontFamily 를 일본어 서체로 바꿔 끼우는데, 그러면 저장 결과와 서체가 어긋난다.
 * includeFontPadding 을 끄는 것도 같은 이유다 — 안드로이드는 기본으로 줄 위아래에
 * 여백을 더해서 글자가 아래로 밀린다. Skia 의 Paragraph 는 그 여백이 없다.
 */
function FrameText({
  element,
  fontSize: size,
}: {
  element: TextElement;
  fontSize: number;
}) {
  return (
    // 시스템 글꼴 크기(설정 > 글자 크기)를 따라 커지면 저장 결과보다 글자가
    // 커진다. 캔버스 위 글자는 인쇄물의 일부라 기기 설정과 무관해야 한다.
    <RNText
      allowFontScaling={false}
      style={[styles.frameText, {fontSize: size, color: element.color}]}>
      {splitTextRuns(element.content, element.fontWeight, element.font).map(
        (run, index) => (
          <RNText key={index} style={{fontFamily: run.fontFamily}}>
            {run.text}
          </RNText>
        ),
      )}
    </RNText>
  );
}

type DraggableTextProps = {
  element: TextElement;
  canvasWidth: number;
  canvasHeight: number;
  selected: boolean;
  onSelect: () => void;
  onMove: (xRatio: number, yRatio: number) => void;
};

function DraggableText({
  element,
  canvasWidth,
  canvasHeight,
  selected,
  onSelect,
  onMove,
}: DraggableTextProps) {
  const start = React.useRef({x: element.xRatio, y: element.yRatio});

  // PanResponder는 useMemo로 한 번만 만들어지므로, 핸들러 안에서 매번 최신 값을
  // 읽으려면 ref를 거쳐야 한다. element/onSelect/onMove를 그대로 클로저에 담으면
  // 드래그 후 다시 눌렀을 때 처음 렌더 시점의 좌표로 되돌아가는 버그가 생긴다.
  const elementRef = React.useRef(element);
  elementRef.current = element;
  const onSelectRef = React.useRef(onSelect);
  onSelectRef.current = onSelect;
  const onMoveRef = React.useRef(onMove);
  onMoveRef.current = onMove;

  // 상하좌우 전부 DRAG_OVERFLOW_PX만큼만 캔버스 밖으로 나가게 하려면 실제
  // 렌더된 크기(폰트 크기·글자수에 따라 바뀐다)를 알아야 한다 — onLayout으로
  // 잰다. 값 자체는 ref로 들고 있다가 핸들러 안에서 최신 것을 읽는다.
  const sizeRef = React.useRef({width: 0, height: 0});

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start.current = {
            x: elementRef.current.xRatio,
            y: elementRef.current.yRatio,
          };
          onSelectRef.current();
        },
        onPanResponderMove: (
          _event: GestureResponderEvent,
          gesture: PanResponderGestureState,
        ) => {
          const xPx = clamp(
            start.current.x * canvasWidth + gesture.dx,
            -DRAG_OVERFLOW_PX,
            canvasWidth - sizeRef.current.width + DRAG_OVERFLOW_PX,
          );
          const yPx = clamp(
            start.current.y * canvasHeight + gesture.dy,
            -DRAG_OVERFLOW_PX,
            canvasHeight - sizeRef.current.height + DRAG_OVERFLOW_PX,
          );
          onMoveRef.current(xPx / canvasWidth, yPx / canvasHeight);
        },
      }),
    [canvasWidth, canvasHeight],
  );

  const previewFontSize = (element.fontSize / 1200) * canvasWidth;

  return (
    <View
      {...responder.panHandlers}
      onLayout={event => {
        sizeRef.current = {
          width: event.nativeEvent.layout.width,
          height: event.nativeEvent.layout.height,
        };
      }}
      style={[
        styles.textDraggable,
        {
          // 테두리·여백만큼 바깥으로 빼서, 선택 여부와 상관없이 글자의 왼쪽
          // 위가 (xRatio, yRatio)에 오게 한다. 저장할 때 그 점에 그린다.
          left: element.xRatio * canvasWidth - TEXT_BOX_INSET,
          top: element.yRatio * canvasHeight - TEXT_BOX_INSET,
        },
        selected && styles.textDraggableSelected,
      ]}>
      <FrameText element={element} fontSize={previewFontSize} />
    </View>
  );
}

/** 저장된 스티커의 위치·크기·각도. 예전 프레임은 각도가 없어서 0 으로 읽는다. */
function stickerPose(element: StickerElement): StickerPose {
  return {
    xRatio: element.xRatio,
    yRatio: element.yRatio,
    widthRatio: element.widthRatio,
    rotation: element.rotation ?? 0,
  };
}

type DraggableStickerProps = {
  element: StickerElement;
  canvasWidth: number;
  canvasHeight: number;
  selected: boolean;
  onSelect: () => void;
  /** 손을 뗄 때 한 번 불린다. 움직이는 동안은 이 스티커만 다시 그린다. */
  onChange: (pose: StickerPose) => void;
};

type StickerGesture = {
  mode: 'pan' | 'pinch';
  pose: StickerPose;
  x: number;
  y: number;
  distance: number;
  angle: number;
};

/**
 * 한 손가락으로 끌면 옮기고, 두 손가락으로 벌리거나 오므리면 크기를, 비틀면
 * 각도를 바꾼다.
 *
 * 움직이는 동안의 값은 이 컴포넌트 안에만 들고 있다가 손을 뗄 때 위로
 * 올린다. 손가락이 움직일 때마다 화면 전체(캔버스·툴바·다른 요소)를 다시
 * 그리면 회전이 뚝뚝 끊긴다.
 *
 * 손가락 수가 바뀌는 순간에는 기준을 다시 잡는다 — 한 손가락으로 끌다가
 * 두 번째 손가락을 대도 스티커가 튀지 않는다.
 */
function DraggableSticker({
  element,
  canvasWidth,
  canvasHeight,
  selected,
  onSelect,
  onChange,
}: DraggableStickerProps) {
  const [live, setLive] = React.useState<StickerPose | null>(null);
  const liveRef = React.useRef<StickerPose | null>(null);
  const gestureRef = React.useRef<StickerGesture | null>(null);

  // DraggableText와 같은 이유로 최신 값을 ref에 담아 둔다 — 자세한 설명은
  // 위 DraggableText의 주석 참고.
  const elementRef = React.useRef(element);
  elementRef.current = element;
  const onSelectRef = React.useRef(onSelect);
  onSelectRef.current = onSelect;
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  const responder = React.useMemo(() => {
    const current = () => liveRef.current ?? stickerPose(elementRef.current);

    const begin = (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      if (touches.length >= 2) {
        const [a, b] = touches;
        gestureRef.current = {
          mode: 'pinch',
          pose: current(),
          x: (a.pageX + b.pageX) / 2,
          y: (a.pageY + b.pageY) / 2,
          distance: Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY),
          angle: Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX),
        };
      } else if (touches.length === 1) {
        gestureRef.current = {
          mode: 'pan',
          pose: current(),
          x: touches[0].pageX,
          y: touches[0].pageY,
          distance: 0,
          angle: 0,
        };
      }
    };

    const update = (pose: StickerPose) => {
      liveRef.current = pose;
      setLive(pose);
    };

    const finish = () => {
      gestureRef.current = null;
      const pose = liveRef.current;
      liveRef.current = null;
      if (pose) {
        onChangeRef.current(pose);
      }
      setLive(null);
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // 두 번째 손가락이 스티커 밖(캔버스)에 닿아도 이 스티커가 계속 받는다.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => {
        onSelectRef.current();
        begin(event);
      },
      onPanResponderMove: event => {
        const touches = event.nativeEvent.touches;
        const wantPinch = touches.length >= 2;
        const gesture = gestureRef.current;
        if (!gesture || (gesture.mode === 'pinch') !== wantPinch) {
          begin(event);
          return;
        }
        const aspect = elementRef.current.aspectRatio;
        if (gesture.mode === 'pinch') {
          const [a, b] = touches;
          const distance = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
          const angle = Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX);
          update(
            transformSticker(gesture.pose, aspect, canvasWidth, canvasHeight, {
              scale: distance / Math.max(gesture.distance, 1),
              rotation: angleDeltaDegrees(gesture.angle, angle),
              dx: (a.pageX + b.pageX) / 2 - gesture.x,
              dy: (a.pageY + b.pageY) / 2 - gesture.y,
            }),
          );
          return;
        }
        const touch = touches[0];
        const stickerWidth = gesture.pose.widthRatio * canvasWidth;
        const stickerHeight = stickerWidth / aspect;
        const xPx = clamp(
          gesture.pose.xRatio * canvasWidth + (touch.pageX - gesture.x),
          -DRAG_OVERFLOW_PX,
          canvasWidth - stickerWidth + DRAG_OVERFLOW_PX,
        );
        const yPx = clamp(
          gesture.pose.yRatio * canvasHeight + (touch.pageY - gesture.y),
          -DRAG_OVERFLOW_PX,
          canvasHeight - stickerHeight + DRAG_OVERFLOW_PX,
        );
        update({
          ...gesture.pose,
          xRatio: xPx / canvasWidth,
          yRatio: yPx / canvasHeight,
        });
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, [canvasWidth, canvasHeight]);

  const pose = live ?? stickerPose(element);
  const width = pose.widthRatio * canvasWidth;
  const height = width / element.aspectRatio;

  return (
    <View
      {...responder.panHandlers}
      style={[
        styles.draggable,
        {
          left: pose.xRatio * canvasWidth,
          top: pose.yRatio * canvasHeight,
          width,
          height,
          transform: [{rotate: `${pose.rotation}deg`}],
        },
        selected && styles.draggableSelected,
      ]}>
      <Image
        source={{uri: element.uri}}
        style={styles.stickerImage}
        resizeMode="contain"
      />
    </View>
  );
}

/**
 * 굵기·서체 칩. 실제로 저장될 서체로 글자를 보여 준다
 * (FrameText 와 같은 이유로 RN Text).
 */
function StyleChip({
  active,
  label,
  sample,
  fontFamily,
  onPress,
}: {
  active: boolean;
  label: string;
  sample: string;
  fontFamily: string | undefined;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected: active}}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.weightChip, active && styles.weightChipActive]}>
      <RNText
        style={[
          styles.weightChipText,
          {fontFamily},
          active && styles.weightChipTextActive,
        ]}>
        {sample}
      </RNText>
    </Pressable>
  );
}

type ToolbarProps = {
  element: TextElement;
  insetBottom: number;
  onChangeContent: (content: string) => void;
  onChangeFontSize: (fontSize: number) => void;
  /** 굵기 칩이나 간판체 칩을 눌렀을 때. 굵기를 고르면 서체는 기본으로 돌아간다. */
  onChangeStyle: (style: Pick<TextElement, 'fontWeight' | 'font'>) => void;
  onChangeColor: (color: string) => void;
  onOpenColorPicker: () => void;
  onDelete: () => void;
  onDone: () => void;
};

function TextStyleToolbar({
  element,
  insetBottom,
  onChangeContent,
  onChangeFontSize,
  onChangeStyle,
  onChangeColor,
  onOpenColorPicker,
  onDelete,
  onDone,
}: ToolbarProps) {
  const t = useT();
  return (
    <View style={[styles.styleToolbar, {paddingBottom: insetBottom + 20}]}>
      <View style={styles.styleRow}>
        <TextInput
          value={element.content}
          onChangeText={onChangeContent}
          placeholder={t.frame.textPlaceholder}
          style={styles.contentInput}
        />
        <DeleteButton label={t.frame.deleteText} onPress={onDelete} />
        <DonePill label={t.common.done} a11yLabel={t.frame.editDone} onPress={onDone} />
      </View>

      <View style={[styles.styleRow, styles.controlRow]}>
        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>{t.frame.sizeLabel}</Text>
          <Stepper
            value={String(element.fontSize)}
            smallerLabel={t.frame.textSmaller}
            biggerLabel={t.frame.textBigger}
            onSmaller={() => onChangeFontSize(Math.max(24, element.fontSize - 8))}
            onBigger={() => onChangeFontSize(Math.min(160, element.fontSize + 8))}
          />
        </View>

        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>{t.frame.styleLabel}</Text>
          <View style={styles.weightChips}>
            {TEXT_WEIGHTS.map(weight => (
              <StyleChip
                key={weight}
                active={
                  !element.font &&
                  weight === normalizeWeight(element.fontWeight)
                }
                label={t.frame.weight[weight]}
                sample={t.frame.sampleGlyph}
                fontFamily={
                  splitTextRuns(t.frame.sampleGlyph, weight)[0]?.fontFamily
                }
                onPress={() =>
                  onChangeStyle({fontWeight: weight, font: undefined})
                }
              />
            ))}
            <StyleChip
              active={element.font === 'ganpan'}
              label={t.frame.fontGanpan}
              sample={t.frame.sampleGlyph}
              fontFamily={GANPAN_FAMILY}
              onPress={() =>
                onChangeStyle({fontWeight: element.fontWeight, font: 'ganpan'})
              }
            />
          </View>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.colorScroll}
        contentContainerStyle={styles.colorScrollContent}>
        {PALETTE.map(hex => (
          <Pressable
            key={hex}
            accessibilityRole="button"
            accessibilityLabel={t.frame.textColorA11y(hex)}
            onPress={() => onChangeColor(hex)}
            style={[
              styles.swatchSmall,
              {backgroundColor: hex},
              hex === element.color && styles.swatchSelected,
            ]}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.frame.pickColorDirect}
          onPress={onOpenColorPicker}
          style={styles.customSwatchTrigger}>
          <Text style={styles.customSwatchTriggerText}>+</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const STICKER_WIDTH_RATIO_STEP = 0.04;
/** 회전 버튼 한 번에 도는 각도. 손가락으로는 1도 단위로 자유롭게 돌린다. */
const STICKER_ROTATION_STEP = 15;

type StickerToolbarProps = {
  element: StickerElement;
  insetBottom: number;
  onChangeWidthRatio: (widthRatio: number) => void;
  onChangeRotation: (rotation: number) => void;
  onDelete: () => void;
  onDone: () => void;
};

function StickerStyleToolbar({
  element,
  insetBottom,
  onChangeWidthRatio,
  onChangeRotation,
  onDelete,
  onDone,
}: StickerToolbarProps) {
  const t = useT();
  const rotation = element.rotation ?? 0;
  return (
    <View style={[styles.styleToolbar, {paddingBottom: insetBottom + 20}]}>
      <View style={styles.styleRow}>
        <Text style={styles.stickerToolbarTitle}>{t.frame.sticker}</Text>
        <View style={styles.styleRowSpacer} />
        <DeleteButton label={t.frame.deleteSticker} onPress={onDelete} />
        <DonePill label={t.common.done} a11yLabel={t.frame.editDone} onPress={onDone} />
      </View>

      <View style={styles.controlGroup}>
        <Text style={styles.controlLabel}>{t.frame.sizeLabel}</Text>
        <Stepper
          value={`${Math.round(element.widthRatio * 100)}%`}
          valueWidth={52}
          smallerLabel={t.frame.stickerSmaller}
          biggerLabel={t.frame.stickerBigger}
          onSmaller={() =>
            onChangeWidthRatio(
              Math.max(
                STICKER_WIDTH_RATIO_MIN,
                element.widthRatio - STICKER_WIDTH_RATIO_STEP,
              ),
            )
          }
          onBigger={() =>
            onChangeWidthRatio(
              Math.min(
                STICKER_WIDTH_RATIO_MAX,
                element.widthRatio + STICKER_WIDTH_RATIO_STEP,
              ),
            )
          }
        />
      </View>

      <View style={styles.controlGroup}>
        <Text style={styles.controlLabel}>{t.frame.rotateLabel}</Text>
        <View style={styles.bgSizeRow}>
          <Stepper
            value={`${Math.round(rotation)}°`}
            valueWidth={52}
            smallerLabel={t.frame.stickerRotateLeft}
            biggerLabel={t.frame.stickerRotateRight}
            onSmaller={() =>
              onChangeRotation(snapRotation(rotation - STICKER_ROTATION_STEP))
            }
            onBigger={() =>
              onChangeRotation(snapRotation(rotation + STICKER_ROTATION_STEP))
            }
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeRotation(0)}
            disabled={rotation === 0}
            style={({pressed}) => [
              styles.bgFitButton,
              rotation === 0 && styles.disabledControl,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.bgFitButtonText}>
              {t.frame.stickerStraighten}
            </Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.bgAdjustHint}>{t.frame.stickerGestureHint}</Text>
    </View>
  );
}

type BackgroundToolbarProps = {
  transform: BackgroundTransform;
  fill: BackgroundFill;
  insetBottom: number;
  onSmaller: () => void;
  onBigger: () => void;
  onFit: () => void;
  onChangeFill: (fill: BackgroundFill) => void;
  onDone: () => void;
};

/** 배경 사진 크기·위치와 빈 곳 채우기를 고르는 툴바. */
function BackgroundStyleToolbar({
  transform,
  fill,
  insetBottom,
  onSmaller,
  onBigger,
  onFit,
  onChangeFill,
  onDone,
}: BackgroundToolbarProps) {
  const t = useT();
  return (
    <View style={[styles.styleToolbar, {paddingBottom: insetBottom + 20}]}>
      <View style={styles.styleRow}>
        <Text style={styles.stickerToolbarTitle}>{t.frame.bgAdjustTitle}</Text>
        <View style={styles.styleRowSpacer} />
        <DonePill label={t.common.done} a11yLabel={t.frame.editDone} onPress={onDone} />
      </View>

      <View style={styles.controlGroup}>
        <Text style={styles.controlLabel}>{t.frame.sizeLabel}</Text>
        <View style={styles.bgSizeRow}>
          <Stepper
            value={`${Math.round(transform.scale * 100)}%`}
            valueWidth={56}
            smallerLabel={t.frame.bgSmaller}
            biggerLabel={t.frame.bgBigger}
            onSmaller={onSmaller}
            onBigger={onBigger}
          />
          <Pressable
            accessibilityRole="button"
            onPress={onFit}
            style={({pressed}) => [styles.bgFitButton, pressed && styles.pressed]}>
            <Text style={styles.bgFitButtonText}>{t.frame.bgFit}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.controlGroup}>
        <Text style={styles.controlLabel}>{t.frame.bgFillLabel}</Text>
        <View style={styles.bgFillSegment}>
          {BACKGROUND_FILLS.map(option => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{selected: option === fill}}
              onPress={() => onChangeFill(option)}
              style={[
                styles.bgFillOption,
                option === fill && styles.bgFillOptionActive,
              ]}>
              <Text
                style={[
                  styles.bgFillOptionText,
                  option === fill && styles.bgFillOptionTextActive,
                ]}>
                {t.frame.bgFill[option]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Text style={styles.bgAdjustHint}>{t.frame.bgAdjustHint}</Text>
    </View>
  );
}

function DeleteButton({label, onPress}: {label: string; onPress: () => void}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({pressed}) => [styles.iconButton, pressed && styles.pressed]}>
      <LineIcon path={ICON_PATHS.trash} size={20} color={DANGER} />
    </Pressable>
  );
}

function DonePill({
  label,
  a11yLabel,
  onPress,
}: {
  label: string;
  a11yLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      onPress={onPress}
      style={({pressed}) => [styles.donePill, pressed && styles.pressed]}>
      <Text style={styles.donePillText}>{label}</Text>
    </Pressable>
  );
}

function Stepper({
  value,
  valueWidth = 36,
  smallerLabel,
  biggerLabel,
  onSmaller,
  onBigger,
}: {
  value: string;
  valueWidth?: number;
  smallerLabel: string;
  biggerLabel: string;
  onSmaller: () => void;
  onBigger: () => void;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={smallerLabel}
        onPress={onSmaller}
        style={({pressed}) => [styles.stepButton, pressed && styles.pressed]}>
        <Text style={styles.stepButtonText}>−</Text>
      </Pressable>
      <Text style={[styles.stepValue, {width: valueWidth}]}>{value}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={biggerLabel}
        onPress={onBigger}
        style={({pressed}) => [styles.stepButton, pressed && styles.pressed]}>
        <Text style={styles.stepButtonText}>+</Text>
      </Pressable>
    </View>
  );
}

type RgbSliderProps = {
  channel: keyof Rgb;
  value: number;
  onChange: (value: number) => void;
};

/**
 * 슬라이더 라이브러리 없이 PanResponder로 직접 만든다.
 *
 * 트랙 전체가 아니라 손잡이(막대)에만 팬레스폰더를 붙인다 — 예전엔 트랙
 * 전체가 터치를 가로채서, 시트를 스크롤하려고 트랙 위에서 위아래로 쓸어도
 * 슬라이더가 그걸 가로 드래그로 먼저 가로채 값이 바뀌면서 스크롤이 아예
 * 안 됐다. 손잡이(작은 원)만 반응하게 하면 트랙 위 스와이프는 그대로
 * ScrollView로 넘어가고, 값은 손잡이를 직접 잡고 끌 때만 바뀐다.
 */
function RgbSlider({channel, value, onChange}: RgbSliderProps) {
  const widthRef = React.useRef(0);
  const startValueRef = React.useRef(value);
  const valueRef = React.useRef(value);
  valueRef.current = value;
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const inputRef = React.useRef<React.ElementRef<typeof TextInput>>(null);

  const [textValue, setTextValue] = React.useState(String(value));
  React.useEffect(() => {
    setTextValue(String(value));
  }, [value]);

  const commitTextValue = () => {
    const parsed = parseInt(textValue, 10);
    if (Number.isNaN(parsed)) {
      setTextValue(String(value));
      return;
    }
    onChangeRef.current(clamp255(parsed));
  };

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startValueRef.current = valueRef.current;
        },
        onPanResponderMove: (
          _event: GestureResponderEvent,
          gesture: PanResponderGestureState,
        ) => {
          const width = widthRef.current;
          if (width <= 0) {
            return;
          }
          onChangeRef.current(
            clamp255(startValueRef.current + (gesture.dx / width) * 255),
          );
        },
      }),
    [],
  );

  const percent = (value / 255) * 100;

  return (
    <View style={styles.rgbSliderRow}>
      <Text style={styles.rgbSliderLabel}>{CHANNEL_LABEL[channel]}</Text>
      <View
        style={styles.rgbSliderTrack}
        onLayout={event => {
          widthRef.current = event.nativeEvent.layout.width;
        }}>
        <View
          style={[
            styles.rgbSliderFill,
            {width: `${percent}%`, backgroundColor: CHANNEL_TINT[channel]},
          ]}
        />
        <View
          {...responder.panHandlers}
          hitSlop={{top: 14, bottom: 14, left: 14, right: 14}}
          style={[styles.rgbSliderThumb, {left: `${percent}%`}]}
        />
      </View>
      <TapToFocusInput
        inputRef={inputRef}
        value={textValue}
        onChangeText={setTextValue}
        onSubmitEditing={commitTextValue}
        onBlur={commitTextValue}
        keyboardType="number-pad"
        maxLength={3}
        selectTextOnFocus
        style={styles.rgbSliderValueInput}
      />
    </View>
  );
}

type RgbHexEditorProps = {
  color: string;
  onChange: (hex: string) => void;
};

function RgbHexEditor({color, onChange}: RgbHexEditorProps) {
  const t = useT();
  const [hexInput, setHexInput] = React.useState(color);
  const [hexError, setHexError] = React.useState(false);
  const hexInputRef = React.useRef<React.ElementRef<typeof TextInput>>(null);

  React.useEffect(() => {
    setHexInput(color);
    setHexError(false);
  }, [color]);

  const rgb = hexToRgb(color) ?? {r: 0, g: 0, b: 0};

  const updateChannel = (channel: keyof Rgb, next: number) => {
    const updated: Rgb = {...rgb};
    updated[channel] = next;
    onChange(rgbToHex(updated));
  };

  const applyHex = () => {
    const parsed = hexToRgb(hexInput);
    if (!parsed) {
      setHexError(true);
      return;
    }
    onChange(rgbToHex(parsed));
  };

  return (
    <View style={styles.rgbEditor}>
      <View style={[styles.colorPreviewLarge, {backgroundColor: color}]} />
      <RgbSlider
        channel="r"
        value={rgb.r}
        onChange={v => updateChannel('r', v)}
      />
      <RgbSlider
        channel="g"
        value={rgb.g}
        onChange={v => updateChannel('g', v)}
      />
      <RgbSlider
        channel="b"
        value={rgb.b}
        onChange={v => updateChannel('b', v)}
      />

      <View style={styles.hexRow}>
        <TapToFocusInput
          inputRef={hexInputRef}
          value={hexInput}
          onChangeText={text => {
            setHexInput(text);
            setHexError(false);
          }}
          onSubmitEditing={applyHex}
          placeholder="#RRGGBB"
          autoCapitalize="characters"
          autoCorrect={false}
          style={[styles.hexInput, hexError && styles.hexInputError]}
        />
        <Pressable
          accessibilityRole="button"
          onPress={applyHex}
          style={styles.hexApplyButton}>
          <Text style={styles.hexApplyButtonText}>{t.common.apply}</Text>
        </Pressable>
      </View>
      {hexError ? (
        <Text style={styles.hexErrorText}>{t.frame.badHex}</Text>
      ) : null}
    </View>
  );
}

type ColorPickerSheetProps = {
  visible: boolean;
  title: string;
  color: string;
  insetBottom: number;
  onChange: (hex: string) => void;
  onClose: () => void;
  /** 배경 색상 시트에서만 준다 — 있으면 "사진으로 배경 만들기" 항목이 나온다. */
  onPickImage?: () => void;
  hasImage?: boolean;
  onClearImage?: () => void;
  /** 배경 사진이 있을 때 "사진 위치 조절" 로 들어간다. */
  onAdjustImage?: () => void;
};

function ColorPickerSheet({
  visible,
  title,
  color,
  insetBottom,
  onChange,
  onClose,
  onPickImage,
  hasImage,
  onClearImage,
  onAdjustImage,
}: ColorPickerSheetProps) {
  const t = useT();
  const {height: windowHeight} = useWindowDimensions();
  const sheetMaxHeight = windowHeight * COLOR_SHEET_HEIGHT_RATIO;
  const keyboardHeight = useKeyboardHeight();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}>
      {/* 뒤로 닫는 영역과 시트를 부모-자식이 아니라 형제로 둔다 — 예전처럼
          시트를 Pressable로 감싸서 뒤 배경 탭을 막으면, RN의 JS 제스처
          responder가 그 Pressable에 걸려서 안의 네이티브 ScrollView가
          스크롤을 가로챌 기회를 아예 못 얻는다(터치가 JS 쪽에 잡히면 보통의
          안드로이드 뷰 계층 터치 전달을 안 탄다). 닫는 영역을 시트 위쪽
          "남는 공간"에만 딱 맞게 형제로 분리하면 시트 영역은 터치를 가로채는
          Pressable이 전혀 없어 스크롤이 정상 동작한다. */}
      <View style={styles.colorSheetContainer}>
        <Pressable style={styles.colorSheetDismissArea} onPress={onClose} />
        {/* KeyboardAvoidingView는 Modal 안에서 잘 안 맞는다 — "height" 방식은
            이미 1/3로 줄여둔 시트 높이에서 키보드 높이를 빼려다 음수가 나와
            시트가 통째로 사라졌다. 실측한 키보드 높이(useKeyboardHeight)만큼
            직접 marginBottom을 줘서 시트를 밀어올린다. */}
        <View
          style={[
            styles.sheet,
            {
              maxHeight: sheetMaxHeight,
              marginBottom: keyboardHeight,
              paddingBottom: insetBottom + 20,
            },
          ]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Pressable accessibilityRole="button" onPress={onClose}>
              <Text style={styles.sheetDoneText}>{t.common.done}</Text>
            </Pressable>
          </View>
          <Text style={styles.sheetSubtitle}>{t.frame.pickColor}</Text>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.swatchGrid}>
              {PALETTE.map(hex => (
                <Pressable
                  key={hex}
                  accessibilityRole="button"
                  accessibilityLabel={t.frame.colorA11y(hex)}
                  onPress={() => onChange(hex)}
                  style={[
                    styles.swatch,
                    {backgroundColor: hex},
                    hex === color && styles.swatchSelected,
                  ]}
                />
              ))}
            </View>
            <RgbHexEditor color={color} onChange={onChange} />
            {onPickImage ? (
              <View style={styles.bgImageSection}>
                <Pressable
                  accessibilityRole="button"
                  onPress={onPickImage}
                  style={styles.bgImageButton}>
                  <Text style={styles.bgImageButtonText}>
                    {t.frame.bgFromPhoto}
                  </Text>
                </Pressable>
                {hasImage && onAdjustImage ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={onAdjustImage}
                    style={styles.bgImageButton}>
                    <Text style={styles.bgImageButtonText}>
                      {t.frame.bgAdjust}
                    </Text>
                  </Pressable>
                ) : null}
                {hasImage ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={onClearImage}
                    style={styles.bgImageClearButton}>
                    <Text style={styles.bgImageClearButtonText}>
                      {t.frame.bgClearPhoto}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

type StickerSourceSheetProps = {
  visible: boolean;
  insetBottom: number;
  onPickFromGallery: () => void;
  onPickDefault: (sticker: DefaultSticker) => void;
  onClose: () => void;
};

/**
 * "스티커" 버튼을 누르면 뜨는 첫 화면 — "갤러리에서 선택"과 기본 스티커
 * 그리드(DEFAULT_STICKERS)를 함께 보여준다. 기본 스티커가 늘어나면
 * defaultStickers.ts에 추가하기만 하면 여기 그리드에 자동으로 나온다.
 */
function StickerSourceSheet({
  visible,
  insetBottom,
  onPickFromGallery,
  onPickDefault,
  onClose,
}: StickerSourceSheetProps) {
  const t = useT();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, {paddingBottom: insetBottom + 20}]}
          onPress={() => {}}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t.frame.sticker}</Text>
            <Pressable accessibilityRole="button" onPress={onClose}>
              <Text style={styles.sheetDoneText}>{t.common.done}</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={onPickFromGallery}
            style={styles.galleryRow}>
            <View style={styles.galleryRowIcon}>
              <Image
                source={images.stickerGallery}
                style={styles.galleryRowIconImage}
                resizeMode="contain"
              />
            </View>
            <View style={styles.galleryRowTextGroup}>
              <Text style={styles.galleryRowTitle}>
                {t.frame.pickFromGallery}
              </Text>
              <Text style={styles.galleryRowSubtitle}>
                {t.frame.pickFromGalleryHint}
              </Text>
            </View>
            <Text style={styles.galleryRowChevron}>›</Text>
          </Pressable>

          {DEFAULT_STICKERS.length > 0 ? (
            <>
              <Text style={styles.defaultStickerLabel}>
                {t.frame.defaultStickers}
              </Text>
              {/* 스티커가 47개라 한 화면에 안 들어간다. 시트 자체는 maxHeight
                  로 묶여 있으므로, 넘치는 만큼은 여기서 스크롤한다. 위의
                  "갤러리에서 선택" 줄은 고정으로 남겨 둔다. */}
              <ScrollView
                style={styles.defaultStickerScroll}
                contentContainerStyle={styles.defaultStickerGrid}>
                {DEFAULT_STICKERS.map(sticker => (
                  <Pressable
                    key={sticker.id}
                    accessibilityRole="button"
                    accessibilityLabel={
                      // 같은 종류가 여럿이면 번호를 붙여 서로 구분되게 읽어 준다.
                      sticker.labelIndex
                        ? `${t.stickers[sticker.labelKey]} ${sticker.labelIndex}`
                        : t.stickers[sticker.labelKey]
                    }
                    onPress={() => onPickDefault(sticker)}
                    style={styles.defaultStickerItem}>
                    <Image
                      source={{uri: sticker.uri}}
                      style={styles.defaultStickerImage}
                      resizeMode="contain"
                    />
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  title: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    fontSize: 20,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  completeButton: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    width: undefined,
  },
  completeButtonLabel: {
    fontSize: 15,
  },
  layoutToggleRow: {
    alignItems: 'center',
    paddingTop: 6,
  },
  layoutToggle: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: 12,
    backgroundColor: SEGMENT_TRACK,
  },
  layoutSegment: {
    width: 96,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layoutSegmentActive: {
    backgroundColor: colors.white,
    elevation: 1,
    shadowColor: colors.black,
    shadowOpacity: 0.1,
    shadowRadius: 3,
    shadowOffset: {width: 0, height: 1},
  },
  layoutSegmentText: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    includeFontPadding: false,
  },
  layoutSegmentTextActive: {
    color: colors.textPrimary,
  },
  canvasArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    elevation: 3,
    shadowColor: colors.black,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 2},
  },
  slotTranslucent: {
    opacity: 0.55,
  },
  disabledControl: {
    opacity: 0.4,
  },
  bgSizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bgFitButton: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: colors.surfaceMuted,
    justifyContent: 'center',
  },
  bgFitButtonText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  bgFillSegment: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 22,
    backgroundColor: SEGMENT_TRACK,
  },
  bgFillOption: {
    flex: 1,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bgFillOptionActive: {
    backgroundColor: colors.white,
    elevation: 1,
    shadowColor: colors.black,
    shadowOpacity: 0.1,
    shadowRadius: 3,
    shadowOffset: {width: 0, height: 1},
  },
  bgFillOptionText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    includeFontPadding: false,
  },
  bgFillOptionTextActive: {
    color: colors.textPrimary,
  },
  bgAdjustHint: {
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  slot: {
    position: 'absolute',
    backgroundColor: colors.slot,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotLabel: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    includeFontPadding: false,
  },
  draggable: {
    position: 'absolute',
  },
  textDraggable: {
    position: 'absolute',
    // 선택하면 보이는 테두리를 처음부터 투명하게 깔아 둔다. 선택할 때만
    // 테두리·여백이 생기면 그만큼 글자가 움직인다. (TEXT_BOX_INSET)
    borderWidth: 1,
    borderColor: 'transparent',
    borderStyle: 'dashed',
    padding: 2,
  },
  textDraggableSelected: {
    borderColor: colors.black,
  },
  frameText: {
    includeFontPadding: false,
  },
  draggableSelected: {
    borderWidth: 1,
    borderColor: colors.black,
    borderStyle: 'dashed',
    padding: 2,
  },
  stickerImage: {
    width: '100%',
    height: '100%',
  },
  pressed: {
    opacity: 0.6,
  },
  toolbar: {
    flexDirection: 'row',
    paddingTop: 10,
    paddingHorizontal: 12,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  toolButton: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  toolTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolButtonCaption: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  backgroundDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.imageBorder,
  },
  styleToolbar: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 14,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  styleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  controlRow: {
    alignItems: 'flex-end',
    gap: 16,
  },
  styleRowSpacer: {
    flex: 1,
  },
  stickerToolbarTitle: {
    fontSize: 17,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  contentInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.textPrimary,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donePill: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donePillText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 15,
    includeFontPadding: false,
  },
  controlGroup: {
    gap: 6,
  },
  controlLabel: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    includeFontPadding: false,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonText: {
    fontSize: 20,
    color: colors.textPrimary,
  },
  stepValue: {
    textAlign: 'center',
    fontSize: 16,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  weightChips: {
    flexDirection: 'row',
    gap: 6,
  },
  weightChip: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  weightChipActive: {
    backgroundColor: colors.button,
  },
  weightChipText: {
    fontSize: 18,
    color: colors.textPrimary,
  },
  weightChipTextActive: {
    color: colors.white,
  },
  colorScroll: {
    flexGrow: 0,
  },
  colorScrollContent: {
    gap: 10,
    paddingRight: 16,
  },
  swatchSmall: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
  },
  customSwatchTrigger: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customSwatchTriggerText: {
    fontSize: 16,
    lineHeight: 16,
    color: colors.textMuted,
    includeFontPadding: false,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  // 색상 시트 전용 — 닫는 영역(dismissArea)과 시트를 형제로 두는 바깥 껍데기.
  colorSheetContainer: {
    flex: 1,
  },
  // 시트 위 "남는 공간"만 차지하는 탭-닫기 영역. 뒤 배경을 어둡게 하지
  // 않아야 캔버스 색을 있는 그대로 비교할 수 있어서 투명으로 둔다.
  // (sheetBackdrop과 구분해서 다른 시트는 그대로 어둡게 유지)
  colorSheetDismissArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '86%',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetDoneText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  galleryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.slot,
  },
  galleryRowIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 기본 스티커처럼 굵은 검은 선의 손그림 아이콘. 흰 타일 안에 둔다.
  galleryRowIconImage: {
    width: 30,
    height: 30,
  },
  galleryRowTextGroup: {
    flex: 1,
    gap: 2,
  },
  galleryRowTitle: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  galleryRowSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    includeFontPadding: false,
  },
  galleryRowChevron: {
    fontSize: 22,
    color: colors.textMuted,
  },
  defaultStickerLabel: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    marginTop: 20,
    marginBottom: 10,
  },
  defaultStickerScroll: {
    // 시트가 maxHeight 로 묶여 있어 flex 로 두면 내용만큼 늘어나 버린다.
    // 스티커 다섯 줄쯤 보이는 높이로 잘라 두고 나머지는 스크롤한다.
    maxHeight: 320,
  },
  defaultStickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingBottom: 4,
  },
  defaultStickerItem: {
    width: 64,
    height: 64,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  defaultStickerImage: {
    width: '100%',
    height: '100%',
  },
  sheetTitle: {
    fontSize: 18,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  sheetSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 4,
    marginBottom: 16,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
  },
  swatchSelected: {
    borderWidth: 2,
    borderColor: colors.black,
  },
  rgbEditor: {
    marginTop: 20,
    gap: 4,
  },
  colorPreviewLarge: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    marginBottom: 14,
  },
  rgbSliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  // 자식 크기에 맞춰 감싸기만 하는 컨테이너 — 투명 Pressable을 TextInput
  // 위에 absoluteFill로 덮기 위한 위치 기준점 역할만 한다.
  tapToFocusWrapper: {
    alignSelf: 'flex-start',
  },
  rgbSliderLabel: {
    width: 14,
    fontSize: 13,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  rgbSliderTrack: {
    flex: 1,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.divider,
    justifyContent: 'center',
  },
  rgbSliderFill: {
    height: '100%',
    borderRadius: 16,
  },
  // 트랙 위에서 값을 바꾸는 손잡이. hitSlop으로 실제 터치 영역은 더
  // 넓지만(트랙 스크롤과 구분되도록), 시각적으로는 작게 유지한다.
  rgbSliderThumb: {
    position: 'absolute',
    top: 4,
    width: 24,
    height: 24,
    marginLeft: -12,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.textPrimary,
  },
  rgbSliderValueInput: {
    width: 64,
    height: 36,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    textAlign: 'right',
    textAlignVertical: 'center',
    paddingHorizontal: 8,
    paddingVertical: 0,
    fontSize: 14,
    includeFontPadding: false,
    color: colors.textPrimary,
  },
  hexRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  hexInput: {
    // flex:1로 행 전체를 채우면 터치 영역도 그만큼 넓어져서, 시트를
    // 스크롤하려고 이 줄 위에서 손가락을 쓸어도 텍스트 입력칸이 먼저
    // 커서 위치 지정으로 가로채 스크롤이 안 먹는다. "#RRGGBB" 정도만
    // 들어가면 되니 폭을 고정해서 나머지 공간은 스크롤이 그대로 통하게 둔다.
    width: 150,
    height: 40,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    paddingHorizontal: 12,
    color: colors.textPrimary,
  },
  hexInputError: {
    borderColor: '#D8342B',
  },
  hexApplyButton: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hexApplyButtonText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  hexErrorText: {
    color: '#D8342B',
    fontSize: 12,
    marginTop: 6,
  },
  bgImageSection: {
    marginTop: 20,
    gap: 10,
  },
  bgImageButton: {
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bgImageButtonText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  bgImageClearButton: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bgImageClearButtonText: {
    color: '#D8342B',
    fontFamily: fonts.bold,
    fontSize: 13,
  },
});
