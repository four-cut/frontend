import React, {useEffect, useMemo, useRef} from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import {Canvas, Picture, Skia, useImage} from '@shopify/react-native-skia';

import {
  clampBackgroundTransform,
  zoomBackgroundTransform,
  type BackgroundFill,
  type BackgroundTransform,
} from './backgroundLayout';
import {paintBackgroundImage} from './drawDesignElements';

type Size = {width: number; height: number};

type LayerProps = {
  uri: string;
  width: number;
  height: number;
  transform: BackgroundTransform;
  fill: BackgroundFill;
  /** 사진을 읽으면 원본 크기를 알려 준다. 끌기·확대 범위를 묶는 데 쓴다. */
  onImageSize?: (size: Size) => void;
};

/**
 * 편집 화면의 배경 사진.
 *
 * 저장·합성과 똑같은 함수(paintBackgroundImage)를 Picture 로 녹화해 그린다.
 * RN Image 로 따로 그리면 줄였을 때의 빈 곳 채우기(가장자리 이어 붙이기·
 * 평균색)를 흉내 낼 수 없고, 위치 계산도 두 벌이 되어 저장 결과와 어긋난다.
 */
export function BackgroundLayer({
  uri,
  width,
  height,
  transform,
  fill,
  onImageSize,
}: LayerProps) {
  const image = useImage(uri);

  const onImageSizeRef = useRef(onImageSize);
  onImageSizeRef.current = onImageSize;
  useEffect(() => {
    if (image) {
      onImageSizeRef.current?.({width: image.width(), height: image.height()});
    }
  }, [image]);

  const picture = useMemo(() => {
    if (!image || width <= 0 || height <= 0) {
      return null;
    }
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, height));
    paintBackgroundImage(canvas, width, height, image, transform, fill);
    return recorder.finishRecordingAsPicture();
  }, [image, width, height, transform, fill]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill}>
        {picture ? <Picture picture={picture} /> : null}
      </Canvas>
    </View>
  );
}

type GestureProps = {
  width: number;
  height: number;
  imageSize: Size | null;
  transform: BackgroundTransform;
  onChange: (next: BackgroundTransform) => void;
};

type Gesture = {
  mode: 'pan' | 'pinch';
  transform: BackgroundTransform;
  x: number;
  y: number;
  distance: number;
};

function touchesOf(event: GestureResponderEvent) {
  return event.nativeEvent.touches;
}

/**
 * 배경 사진 위치 조절 중에 캔버스를 덮는 투명한 판. 한 손가락으로 끌면
 * 옮기고, 두 손가락으로 벌리거나 오므리면 크기를 바꾼다.
 *
 * 손가락 수가 바뀌는 순간(한 손가락으로 끌다가 두 번째 손가락을 대는 등)
 * 기준점을 다시 잡는다. 안 그러면 그 순간 사진이 튄다.
 */
export function BackgroundGestureLayer({
  width,
  height,
  imageSize,
  transform,
  onChange,
}: GestureProps) {
  const latest = useRef({width, height, imageSize, transform, onChange});
  latest.current = {width, height, imageSize, transform, onChange};
  const gesture = useRef<Gesture | null>(null);

  const responder = useMemo(() => {
    const begin = (event: GestureResponderEvent) => {
      const touches = touchesOf(event);
      const {transform: current} = latest.current;
      if (touches.length >= 2) {
        const [a, b] = touches;
        gesture.current = {
          mode: 'pinch',
          transform: current,
          x: (a.locationX + b.locationX) / 2,
          y: (a.locationY + b.locationY) / 2,
          distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
        };
      } else if (touches.length === 1) {
        gesture.current = {
          mode: 'pan',
          transform: current,
          x: touches[0].pageX,
          y: touches[0].pageY,
          distance: 0,
        };
      }
    };

    const move = (event: GestureResponderEvent) => {
      const touches = touchesOf(event);
      const {width: w, height: h, imageSize: size, onChange: emit} =
        latest.current;
      if (!size || w <= 0 || h <= 0) {
        return;
      }
      const wantPinch = touches.length >= 2;
      if (!gesture.current || (gesture.current.mode === 'pinch') !== wantPinch) {
        begin(event);
        return;
      }
      const start = gesture.current;
      let next: BackgroundTransform;
      if (start.mode === 'pinch') {
        const [a, b] = touches;
        const distance = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
        const midX = (a.locationX + b.locationX) / 2;
        const midY = (a.locationY + b.locationY) / 2;
        const zoomed = zoomBackgroundTransform(
          start.transform,
          start.transform.scale * (distance / Math.max(start.distance, 1)),
          start.x / w,
          start.y / h,
        );
        next = {
          ...zoomed,
          offsetX: zoomed.offsetX + (midX - start.x) / w,
          offsetY: zoomed.offsetY + (midY - start.y) / h,
        };
      } else {
        const touch = touches[0];
        next = {
          ...start.transform,
          offsetX: start.transform.offsetX + (touch.pageX - start.x) / w,
          offsetY: start.transform.offsetY + (touch.pageY - start.y) / h,
        };
      }
      emit(clampBackgroundTransform(next, size.width, size.height, w, h));
    };

    const end = () => {
      gesture.current = null;
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: begin,
      onPanResponderMove: move,
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);

  return <View style={StyleSheet.absoluteFill} {...responder.panHandlers} />;
}
