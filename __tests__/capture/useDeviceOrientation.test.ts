/**
 * 같은 자세에서 두 플랫폼이 같은 방향 값을 주는지 본다.
 * 'left' = 기기 위쪽이 왼쪽(반시계로 눕힘). VisionCamera 는 안드로이드에서만
 * 좌우를 반대로 주므로 안드로이드만 뒤집혀야 한다.
 */
import {normalizeDeviceOrientation} from '../../src/capture/useDeviceOrientation';

jest.mock('react-native-vision-camera', () => ({useOrientation: jest.fn()}));

describe('normalizeDeviceOrientation', () => {
  it('안드로이드는 좌우를 뒤집는다', () => {
    expect(normalizeDeviceOrientation('left', 'android')).toBe('right');
    expect(normalizeDeviceOrientation('right', 'android')).toBe('left');
  });

  it('안드로이드도 위아래와 알 수 없음은 그대로다', () => {
    expect(normalizeDeviceOrientation('up', 'android')).toBe('up');
    expect(normalizeDeviceOrientation('down', 'android')).toBe('down');
    expect(normalizeDeviceOrientation(undefined, 'android')).toBeUndefined();
  });

  it('iOS 는 받은 그대로 둔다', () => {
    for (const orientation of ['up', 'right', 'down', 'left'] as const) {
      expect(normalizeDeviceOrientation(orientation, 'ios')).toBe(orientation);
    }
  });
});
