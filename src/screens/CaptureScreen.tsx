import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {Text} from '../components/AppText';
import {useIsFocused, useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
  useVideoOutput,
  type Recorder,
} from 'react-native-vision-camera';

import {images} from '../assets';
import BackButton from '../components/BackButton';
import StrokedText from '../components/StrokedText';
import {useT} from '../i18n';
import {SLOT_ASPECT} from '../capture/stripLayout';
import {useDeviceOrientation} from '../capture/useDeviceOrientation';
import {speedUpSessionVideo} from '../capture/videoSpeed';
import type {CaptureNavigation} from '../navigation/types';
import {useGuardLeaveFlow} from '../navigation/useGuardLeaveFlow';
import {TIMER_SECONDS, useCaptureSession} from '../state/CaptureSessionContext';
import {colors, fonts, fontSize} from '../theme';

/**
 * 가로형에서 카메라 프리뷰에 적용할 회전각.
 *
 * vision-camera 가 프리뷰를 이미 기기 방향에 맞춰 돌려 주므로 0 이 맞다.
 * 오버레이와 달리 프리뷰는 우리가 돌리면 안 된다. 기기에서 0/90/180/270 을
 * 실제로 돌려 보고 0 을 확인했다.
 */
const PREVIEW_ROTATION = 0;

/**
 * 가로형에서 카운트다운을 사용자의 위 가장자리에서 띄우는 거리.
 * 그 가장자리는 화면의 좌우 변이라 가리는 게 없다.
 */
const LS_TOP_GAP = 44;

/**
 * 가로형에서 촬영 버튼 묶음을 사용자의 오른쪽 가장자리에서 띄우는 거리.
 * 여기에 그 가장자리의 inset 이 더해진다. 세로형 푸터가 쓰는 값과 맞췄다.
 */
const LS_SIDE_GAP = 16;

/**
 * 미리보기 위에 얹는 글자의 외곽선 두께.
 *
 * 글자 크기에 비례해 눈에 비슷하게 보이도록 잡았다 — 카운트다운이 72pt,
 * 진행 횟수가 30pt 라(theme/typography.ts) 두께도 그 비율에 맞춘다.
 */
const COUNTDOWN_STROKE = 3;
const PROGRESS_STROKE = 2;

/**
 * 찍힐 때 화면을 하얗게 번쩍인 뒤 사라지기까지의 시간(ms).
 * 카메라 셔터처럼 "방금 찍혔다" 를 눈으로 알려 준다.
 */
const FLASH_FADE_MS = 200;

/**
 * SR-05 촬영.
 *
 * 컷마다 6초를 세고 자동으로 찍는다. 「바로촬영」은 기다리지 않고 즉시 찍는다.
 * 몇 장을 찍을지는 프레임이 정한다(requiredShotCount). 그중에서 슬롯 수만큼
 * 고르는 건 다음 화면이다. 둘은 다른 값이다.
 */
export default function CaptureScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<CaptureNavigation>();
  const isFocused = useIsFocused();
  const {width, height} = useWindowDimensions();
  const {addShot, setVideo, trackTempFile, shotCount, layout} =
    useCaptureSession();
  const t = useT();
  const isLandscape = layout === 'landscape';

  // 물리적 기기 방향. 가로형은 기기를 눕혀야(left/right) 촬영할 수 있다.
  const deviceOrientation = useDeviceOrientation();
  // 한 번 가로로 눕히면 그 방향을 기억한다. 촬영 도중 잠깐 세로로 돌아가도
  // "돌려주세요"가 다시 뜨지 않고, 마지막 가로 방향 기준으로 계속 촬영한다.
  const [captureOrientation, setCaptureOrientation] = useState<
    'left' | 'right' | null
  >(null);
  useEffect(() => {
    if (deviceOrientation === 'left' || deviceOrientation === 'right') {
      setCaptureOrientation(deviceOrientation);
    }
  }, [deviceOrientation]);
  // 가로형인데 아직 한 번도 가로로 눕힌 적 없으면 안내를 띄운다.
  const needsRotate = isLandscape && captureOrientation == null;

  // 눕힌 방향에 따라 화면(세로 고정) 콘텐츠를 반대로 돌려 사용자에게 똑바로
  // 보이게 한다. 기기 상단이 왼쪽을 향하면('left') 콘텐츠를 시계방향(+90)으로,
  // 반대('right')면 반시계(-90)로 돌린다.
  const rotation = captureOrientation === 'left' ? 90 : -90;
  const upright = `${rotation}deg`;

  // 사용자가 보는 "위"와 "오른쪽"이 화면 좌표계의 어느 가장자리인지.
  //
  // 화면은 세로로 고정돼 있고 기기만 눕으므로, 눕힌 방향에 따라 두 방향이
  // 정반대가 된다. 기기를 반시계로 눕히면('left') 기기 상단 = 사용자의 왼쪽,
  // 기기 우변 = 사용자의 위다. 화면 좌표로 옮기면 이렇게 된다.
  //
  //   'left'  (rotation +90) → 사용자 위 = 화면 오른쪽, 사용자 오른쪽 = 화면 아래
  //   'right' (rotation -90) → 사용자 위 = 화면 왼쪽,   사용자 오른쪽 = 화면 위
  //
  // 카운트다운은 사용자의 위, 촬영 버튼은 사용자의 오른쪽에 둔다.
  //
  // 가장자리 여백에는 그 가장자리의 inset 을 더한다. 화면이 세로로 고정돼
  // 있어 insets 도 세로 기준으로 오는데, 눕힌 방향에 따라 촬영 버튼이 놓이는
  // 가장자리가 홈 인디케이터 쪽이 되기도 하고('left' → 화면 아래) 다이나믹
  // 아일랜드 쪽이 되기도 한다('right' → 화면 위). 사용자의 위가 되는 좌우
  // 가장자리는 가리는 게 없어 inset 이 0 이다.
  const userTop =
    rotation === 90
      ? [styles.lsVertical, {right: insets.right + LS_TOP_GAP}]
      : [styles.lsVertical, {left: insets.left + LS_TOP_GAP}];
  const userRight =
    rotation === 90
      ? [styles.lsHorizontal, {bottom: insets.bottom + LS_SIDE_GAP}]
      : [styles.lsHorizontal, {top: insets.top + LS_SIDE_GAP}];

  // 가로형 프리뷰.
  //
  // 오버레이(카운트다운·촬영 버튼)와 달리 프리뷰는 우리가 돌리지 않는다.
  // vision-camera 가 프리뷰를 이미 기기 방향에 맞춰 돌려 주기 때문에, 여기서
  // 한 번 더 돌리면 풍경이 90도 더 돌아간다.
  //
  // 돌리지 않아도 가로로 보이는 이유는, 세로로 고정된 화면을 눕히면 그 자체가
  // 사용자에게는 가로 창이기 때문이다 — 사용자가 보는 가로 길이는 화면의 긴
  // 변(height), 세로 길이는 짧은 변(width) 이다. 그 공간 안에 실제 사진 비율
  // (SLOT_ASPECT.landscape)을 꽉 차게 맞춘 뒤, 화면 좌표로 옮기며 가로·세로를
  // 바꿔 준다.
  const landscapeAspect = SLOT_ASPECT.landscape;
  const viewWidth = Math.min(height, width * landscapeAspect);
  const viewHeight = viewWidth / landscapeAspect;
  // 프리뷰를 돌리지 않으므로 화면 좌표에서는 가로·세로가 뒤바뀐다.
  const previewRotated = PREVIEW_ROTATION % 180 !== 0;
  const previewWidth = previewRotated ? viewWidth : viewHeight;
  const previewHeight = previewRotated ? viewHeight : viewWidth;

  const {hasPermission, requestPermission} = useCameraPermission();
  // containerFormat 기본값 'native' 는 iOS 에서 HEIC 를 뜻한다. Skia 가
  // HEIC 를 디코딩하지 못해 합성 때 사진이 전부 빠지고 흰 종이만 남는다.
  // (Android 는 기본이 JPEG 라 이 문제가 드러나지 않았다.)
  const photoOutput = usePhotoOutput({containerFormat: 'jpeg'});
  // 찍는 과정을 통째로 녹화한다. (OQ-01)
  // 소리는 담지 않아서 녹음 권한이 필요 없다.
  const videoOutput = useVideoOutput({enableAudio: false});
  // 카운트다운이 매초 다시 그려도 Camera 에 같은 배열이 가도록 고정한다.
  const outputs = useMemo(
    () => [photoOutput, videoOutput],
    [photoOutput, videoOutput],
  );
  const recorder = useRef<Recorder | null>(null);

  // 고른 카메라로 세션을 못 여는 경우가 있다(iOS 에서 제보됨). vision-camera 는
  // 기본으로 console.error 만 찍어서, 화면은 멈춘 것처럼 보이고 사용자는 왜
  // 안 되는지 알 수 없다. 에러를 잡아 알리고 카메라를 다시 고르게 한다.
  const [cameraError, setCameraError] = useState<string | null>(null);
  const handleCameraError = useCallback((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('[CaptureScreen] camera error:', message);
    setCameraError(message);
  }, []);

  // Camera 에 'front' 같은 문자열을 그대로 넘기면 해당 카메라가 없을 때 예외를 던진다.
  // 기기를 직접 조회해서 없으면 반대쪽으로 넘긴다. (에뮬레이터는 전면이 없는 경우가 있다)
  const frontDevice = useCameraDevice('front');
  const backDevice = useCameraDevice('back');

  // 촬영을 시작하기 전에 전면/후면을 고르게 한다. 고르기 전엔 카메라를 켜지 않는다.
  const [position, setPosition] = useState<'front' | 'back' | null>(null);
  const device =
    position === 'front'
      ? frontDevice ?? backDevice
      : position === 'back'
      ? backDevice ?? frontDevice
      : null;
  /**
   * 전면 카메라는 찍은 결과도 좌우를 뒤집는다.
   *
   * mirrorMode 기본값 'auto' 는 iOS 에서 automaticallyAdjustsVideoMirroring 이
   * 되는데, 이건 프리뷰만 거울처럼 뒤집고 촬영 결과(사진·영상)는 그대로 둔다.
   * 그래서 화면에서 본 것과 좌우가 반대인 사진이 나온다.
   *
   * 고를 때의 position 이 아니라 실제로 붙은 device 를 본다 — 전면이 없는
   * 기기에서는 전면을 골라도 후면이 열린다.
   */
  const mirrorMode = device?.position === 'front' ? 'on' : 'off';
  const canChooseFront = frontDevice != null;
  const canChooseBack = backDevice != null;
  // 지금까지 찍은 장수. 목표치(shotCount)와 헷갈리지 않게 이름을 나눈다.
  const [taken, setTaken] = useState(0);

  // 촬영 도중 뒤로가기를 막는다. 다 찍으면 풀어 둔다 — 아래 effect 가
  // replace 로 다음 화면에 넘어가는데, 그것까지 막으면 안 된다.
  // (replace 는 녹화를 닫은 뒤라 그 사이에 이 값이 먼저 반영된다.)
  const {confirming} = useGuardLeaveFlow(
    taken > 0 && taken < shotCount,
    t.leaveFlow.bodyShots,
  );
  const [remaining, setRemaining] = useState(TIMER_SECONDS);

  // 카운트다운과 바로촬영이 겹쳐 두 번 찍히는 걸 막는다.
  const capturing = useRef(false);

  // 셔터 플래시. 화면 전체를 덮은 흰 막의 투명도다.
  const flash = useRef(new Animated.Value(0)).current;
  const fireFlash = useCallback(() => {
    flash.setValue(1);
    Animated.timing(flash, {
      toValue: 0,
      duration: FLASH_FADE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [flash]);

  useEffect(() => {
    if (!hasPermission) {
      requestPermission();
    }
  }, [hasPermission, requestPermission]);

  const capture = useCallback(async () => {
    if (capturing.current) {
      return;
    }
    capturing.current = true;
    try {
      // 플래시는 누른 순간이 아니라 센서가 다 찍은 뒤에 띄운다. 전면
      // 카메라는 화면 빛이 얼굴을 비추므로, 노출 중에 화면이 하얘지면 그
      // 컷만 밝게 찍힌다.
      const file = await photoOutput.capturePhotoToFile(
        // 찰칵 소리는 끈다. 찍혔다는 건 플래시로 알린다. 한국·일본 안드로이드
        // 폰은 원래 이 값을 무시하고 소리를 내서 VisionCamera 를 패치했다
        // (patches/). 아이폰은 iOS 18 이상에서 애플이 허용하는 기기만 꺼진다.
        {enableShutterSound: false},
        {onDidCapturePhoto: fireFlash},
      );
      addShot(`file://${file.filePath}`);
      setTaken(count => count + 1);
    } finally {
      // 실패해도 카운트다운을 되돌려 플로우가 멈추지 않게 한다.
      setRemaining(TIMER_SECONDS);
      capturing.current = false;
    }
  }, [addShot, fireFlash, photoOutput]);

  useEffect(() => {
    // 기기를 아직 안 돌렸으면(needsRotate) 카운트다운을 시작하지 않는다.
    if (
      !hasPermission ||
      !device ||
      !isFocused ||
      taken >= shotCount ||
      needsRotate ||
      cameraError ||
      // 나갈지 묻는 동안에는 찍지 않는다.
      confirming
    ) {
      return;
    }
    const timer = setTimeout(() => {
      if (remaining <= 1) {
        capture();
      } else {
        setRemaining(seconds => seconds - 1);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    capture,
    cameraError,
    device,
    hasPermission,
    confirming,
    isFocused,
    needsRotate,
    remaining,
    shotCount,
    taken,
  ]);

  // "계속하기" 로 돌아오면 카운트다운을 처음부터 다시 센다. 확인창을 닫고
  // 자세를 다시 잡을 시간이 필요하다 — 남은 1초에서 바로 찍히면 당황스럽다.
  useEffect(() => {
    if (confirming) {
      setRemaining(TIMER_SECONDS);
    }
  }, [confirming]);

  /** 카메라 세션이 뜬 뒤에야 레코더를 만들 수 있다. */
  const startRecording = useCallback(async () => {
    if (recorder.current) {
      return;
    }
    try {
      const created = await videoOutput.createRecorder({});
      recorder.current = created;
      await created.startRecording(
        filePath => {
          // 녹화가 끝나면 배속본으로 바꿔 세션에 넣는다. 원본은 배속본이
          // 만들어지면 쓸 데가 없지만, 배속이 실패하면 원본이 그대로 쓰인다.
          // 어느 쪽이든 플로우가 끝나면 지운다.
          trackTempFile(filePath);
          speedUpSessionVideo(filePath).then(setVideo);
        },
        () => {
          // 영상 실패가 사진 촬영을 막지는 않는다.
        },
      );
    } catch {
      // 위와 같다.
    }
  }, [setVideo, trackTempFile, videoOutput]);

  useEffect(() => {
    if (taken < shotCount) {
      return;
    }
    // 녹화를 먼저 닫아야 파일이 온전히 마무리된다.
    const finish = async () => {
      try {
        if (recorder.current?.isRecording) {
          await recorder.current.stopRecording();
        }
      } catch {
        // 무시 — 사진은 이미 다 찍혔다.
      }
      // replace 라서 뒤로가기로 촬영을 다시 시작할 수 없다.
      navigation.replace('PhotoSelect');
    };
    finish();
  }, [navigation, shotCount, taken]);

  // 다 채우기 전에 화면을 벗어나면 녹화만 정리한다.
  useEffect(() => {
    return () => {
      recorder.current?.stopRecording().catch(() => {});
    };
  }, []);

  // 권한 거부 시 화면 시안이 없다. (OQ-07)
  if (!hasPermission || (!frontDevice && !backDevice)) {
    return (
      <View style={styles.fallback}>
        <Text style={styles.fallbackText}>
          {hasPermission ? t.capture.noCamera : t.capture.needPermission}
        </Text>
      </View>
    );
  }

  // 촬영 전면/후면을 먼저 고르게 한다 — 촬영 중엔 전환 버튼이 없다.
  if (!position) {
    return (
      <View style={styles.picker}>
        {/* 아직 한 장도 안 찍어 잃을 것이 없다. 확인 없이 직전 화면으로
            돌아간다 — 세로면 레이아웃 선택, 가로면 회전 안내다. */}
        <View style={[styles.pickerHeader, {paddingTop: insets.top}]}>
          <BackButton onPress={() => navigation.goBack()} />
        </View>

        <View style={styles.pickerBody}>
          <Text style={styles.pickTitle}>{t.capture.pickTitle}</Text>
          <View style={styles.pickRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.capture.frontA11y}
              disabled={!canChooseFront}
              onPress={() => setPosition('front')}
              style={({pressed}) => [
                styles.pickButton,
                !canChooseFront && styles.disabled,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.pickButtonLabel}>{t.capture.front}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.capture.backA11y}
              disabled={!canChooseBack}
              onPress={() => setPosition('back')}
              style={({pressed}) => [
                styles.pickButton,
                !canChooseBack && styles.disabled,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.pickButtonLabel}>{t.capture.back}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.fallback}>
        <Text style={styles.fallbackText}>{t.capture.noCamera}</Text>
      </View>
    );
  }

  if (cameraError) {
    return (
      <View style={styles.fallback}>
        <Text style={styles.fallbackText}>{t.capture.cameraFailed}</Text>
        {/* 원인을 제보받을 수 있게 원문 메시지도 작게 보여 준다. */}
        <Text style={styles.errorDetail}>{cameraError}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            // 망가진 세션에 붙어 있던 녹화는 버리고 새 세션에서 다시 시작한다.
            recorder.current?.stopRecording().catch(() => {});
            recorder.current = null;
            setCameraError(null);
            setPosition(null);
          }}
          style={({pressed}) => [styles.retryButton, pressed && styles.pressed]}>
          <Text style={styles.pickButtonLabel}>{t.capture.pickAgain}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View
      style={[styles.container, isLandscape && styles.containerLetterboxed]}>
      <View
        style={[
          styles.rotator,
          isLandscape && {
            width: previewWidth,
            height: previewHeight,
            top: (height - previewHeight) / 2,
            left: (width - previewWidth) / 2,
            transform: [{rotate: `${PREVIEW_ROTATION}deg`}],
          },
        ]}>
        <Camera
          // device만 바꾸면 일부 기기(삼성 등)에서 네이티브 세션이 안 바뀌고
          // 이전 카메라를 계속 붙잡고 있는다. key로 강제 리마운트한다.
          key={device.id}
          style={StyleSheet.absoluteFill}
          isActive={isFocused}
          device={device}
          outputs={outputs}
          mirrorMode={mirrorMode}
          onStarted={startRecording}
          onError={handleCameraError}
        />
      </View>

      {isLandscape ? (
        // 가로형 오버레이는 회전 상자 밖, 화면 절대좌표에 개별 배치한다.
        // 위치는 위에서 구한 userTop/userRight 가 정하고, 글자는 rotation 만큼
        // 돌려 사용자에게 똑바로 보이게 한다 — 상자를 돌리는 각과 같은 각이다.
        !needsRotate && (
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <View pointerEvents="none" style={userTop}>
              <StrokedText
                style={styles.countdown}
                width={COUNTDOWN_STROKE}
                containerStyle={{transform: [{rotate: upright}]}}>
                {remaining}
              </StrokedText>
            </View>
            <View style={userRight}>
              <View style={[styles.footer, {transform: [{rotate: upright}]}]}>
                <StrokedText style={styles.progress} width={PROGRESS_STROKE}>
                  {Math.min(taken + 1, shotCount)}/{shotCount}
                </StrokedText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.capture.shootNow}
                  onPress={capture}
                  style={({pressed}) => [
                    styles.shoot,
                    pressed && styles.pressed,
                  ]}
                />
              </View>
            </View>
          </View>
        )
      ) : (
        <View
          pointerEvents="box-none"
          style={[
            styles.overlay,
            {
              paddingTop: insets.top + 24,
              paddingBottom: insets.bottom + 16,
            },
          ]}>
          <StrokedText style={styles.countdown} width={COUNTDOWN_STROKE}>
            {remaining}
          </StrokedText>

          <View style={styles.footer}>
            <StrokedText style={styles.progress} width={PROGRESS_STROKE}>
              {Math.min(taken + 1, shotCount)}/{shotCount}
            </StrokedText>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.capture.shootNow}
              onPress={capture}
              style={({pressed}) => [styles.shoot, pressed && styles.pressed]}
            />
          </View>
        </View>
      )}

      {/* 가로형인데 아직 기기가 세로면 회전 안내로 덮는다. 가로로 돌리면
          방향이 감지돼 자동으로 사라지고 촬영이 시작된다. (SR-04) */}
      {needsRotate && (
        <View style={styles.rotateGuide}>
          <Image
            source={images.refresh}
            style={styles.rotateIcon}
            resizeMode="contain"
          />
          <Text style={styles.rotateTitle}>{t.rotate.title}</Text>
        </View>
      )}

      {/* 셔터 플래시. 맨 위에 덮되 터치는 그대로 통과시켜 바로촬영을 막지 않는다. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.flash, {opacity: flash}]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // 회전 안내 — 세로로 든 상태에서 똑바로 보이도록 회전하지 않고 화면을 덮는다.
  rotateGuide: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  rotateIcon: {
    width: 66,
    height: 66,
    tintColor: colors.textPrimary,
  },
  rotateTitle: {
    fontSize: fontSize.calloutTitle,
    lineHeight: fontSize.calloutTitle * 1.2,
    fontFamily: fonts.display,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  // 가로형은 레터박스(위아래 여백)가 생기므로 밝은 바탕 대신 검게 채운다.
  containerLetterboxed: {
    backgroundColor: colors.black,
  },
  // 가로형일 땐 기기가 물리적으로 눕혀지지만 화면 자체는 세로로 고정돼 있어
  // (Info.plist 참고) 내용물을 통째로 90도 돌려 화면을 채운다.
  rotator: {
    ...StyleSheet.absoluteFill,
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  // 가로형 오버레이의 뼈대. 어느 가장자리에 붙일지와 얼마나 띄울지는
  // 눕힌 방향을 아는 호출부가 정한다(userTop/userRight).
  //
  // 화면의 긴 변을 따라 붙는 쪽 — 카운트다운.
  lsVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  // 화면의 짧은 변을 따라 붙는 쪽 — 촬영 버튼.
  lsHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  // 카운트다운과 진행 횟수는 카메라 미리보기 위에 떠 있다. 본문용
  // textPrimary(거의 검정)로 두면 어두운 장면에서 통째로 묻혀 안 보인다.
  // 흰 글자에 검은 외곽선을 둘러 어느 장면에서나 읽히게 한다(StrokedText).
  countdown: {
    fontSize: fontSize.countdown,
    lineHeight: fontSize.countdown * 1.2,
    fontFamily: fonts.display,
    color: colors.white,
    includeFontPadding: false,
  },
  footer: {
    alignItems: 'center',
    gap: 10,
  },
  progress: {
    fontSize: fontSize.progress,
    fontFamily: fonts.display,
    color: colors.white,
    includeFontPadding: false,
  },
  // 셔터 버튼 — 카메라 앱의 전형적인 동그란 흰 버튼.
  shoot: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.white,
    borderWidth: 4,
    borderColor: colors.button,
  },
  // 찍힌 순간 화면 전체를 덮었다 사라지는 흰 막.
  flash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.white,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.35,
  },
  // 전면/후면 선택 화면. 머리말에 뒤로 가기가 있어 fallback 과 달리
  // 가운데 정렬을 본문에만 건다.
  picker: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pickerHeader: {
    paddingHorizontal: 16,
  },
  pickerBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  fallback: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  pickTitle: {
    fontSize: fontSize.calloutTitle,
    fontFamily: fonts.display,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  pickRow: {
    flexDirection: 'row',
    gap: 16,
  },
  pickButton: {
    width: 120,
    height: 120,
    borderRadius: 16,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickButtonLabel: {
    color: colors.white,
    fontSize: fontSize.button,
    fontFamily: fonts.bold,
    includeFontPadding: false,
  },
  fallbackText: {
    fontSize: 18,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    includeFontPadding: false,
  },
  errorDetail: {
    paddingHorizontal: 32,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  retryButton: {
    height: 52,
    paddingHorizontal: 28,
    borderRadius: 12,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
