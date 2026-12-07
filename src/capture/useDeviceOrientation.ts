import {Platform} from 'react-native';
import {
  useOrientation,
  type CameraOrientation,
} from 'react-native-vision-camera';

/**
 * VisionCamera 가 준 기기 방향을 문서에 적힌 뜻으로 맞춘다.
 * 'left' 는 기기 위쪽이 왼쪽을 향한 것(반시계로 눕힘), 'right' 는 오른쪽을
 * 향한 것(시계로 눕힘)이다. 화면이 세로로 고정돼 있어서, 가로형 화면들은 이
 * 값을 보고 내용을 직접 돌린다.
 *
 * iOS 는 이 뜻대로 주지만 안드로이드는 좌우를 반대로 준다. 안드로이드 쪽
 * fromDegrees(CameraOrientation+degrees.kt)가 OrientationEventListener 의 90°,
 * 즉 왼쪽 옆면이 위로 가게 시계 방향으로 눕힌 자세를 LEFT 로 바꾸기 때문이다.
 * 사진은 라이브러리가 이 값을 안에서 일관되게 써서 바르게 찍히고, 화면을
 * 돌리는 데 쓸 때만 틀린다.
 *
 * react-native-vision-camera 5.2.3 기준이다. 라이브러리를 올릴 때 fromDegrees
 * 가 고쳐졌으면 여기서 뒤집는 걸 빼야 한다.
 */
export function normalizeDeviceOrientation(
  orientation: CameraOrientation | undefined,
  os: typeof Platform.OS = Platform.OS,
): CameraOrientation | undefined {
  if (os !== 'android') {
    return orientation;
  }
  if (orientation === 'left') {
    return 'right';
  }
  if (orientation === 'right') {
    return 'left';
  }
  return orientation;
}

/** 물리적 기기 방향. useOrientation('device') 대신 이걸 쓴다. */
export function useDeviceOrientation(): CameraOrientation | undefined {
  return normalizeDeviceOrientation(useOrientation('device'));
}
