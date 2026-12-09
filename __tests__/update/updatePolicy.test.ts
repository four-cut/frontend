/**
 * 업데이트 안내 규칙. 지금 버전 < min 이면 필수, < latest 면 권장이다.
 */
import {
  compareVersions,
  decideUpdate,
  parseVersionInfo,
} from '../../src/update/updatePolicy';

const STORE = 'https://play.google.com/store/apps/details?id=com.fourcut.app';

describe('compareVersions', () => {
  it('자리마다 숫자로 견준다', () => {
    expect(compareVersions('0.1.3', '0.1.4')).toBeLessThan(0);
    expect(compareVersions('0.2.0', '0.1.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    // 문자열로 견주면 "10" < "9" 가 된다.
    expect(compareVersions('0.1.10', '0.1.9')).toBeGreaterThan(0);
  });

  it('자리가 모자라면 0 으로 본다', () => {
    expect(compareVersions('0.1', '0.1.0')).toBe(0);
    expect(compareVersions('1', '0.9.9')).toBeGreaterThan(0);
  });
});

describe('decideUpdate', () => {
  const info = {latest: '0.2.0', min: '0.1.2', storeUrl: STORE};

  it('min 보다 낮으면 필수', () => {
    expect(decideUpdate('0.1.1', info)).toBe('required');
  });

  it('min 이상이고 latest 보다 낮으면 권장', () => {
    expect(decideUpdate('0.1.2', info)).toBe('optional');
    expect(decideUpdate('0.1.9', info)).toBe('optional');
  });

  it('latest 이상이면 안내하지 않는다', () => {
    expect(decideUpdate('0.2.0', info)).toBe('none');
    // 스토어에 풀리기 전의 빌드(내부 테스트)다.
    expect(decideUpdate('0.3.0', info)).toBe('none');
  });
});

describe('parseVersionInfo', () => {
  const file = {
    android: {latest: '0.1.3', min: '0.1.0', storeUrl: STORE},
    ios: {latest: '0.1.0', min: '0.1.0', storeUrl: null},
  };

  it('이 플랫폼 몫을 꺼낸다', () => {
    expect(parseVersionInfo(file, 'android')).toEqual(file.android);
  });

  it('스토어 주소가 없으면 안내하지 않는다', () => {
    expect(parseVersionInfo(file, 'ios')).toBeNull();
  });

  it('모양이 틀리면 안내하지 않는다', () => {
    expect(parseVersionInfo(null, 'android')).toBeNull();
    expect(parseVersionInfo('0.1.3', 'android')).toBeNull();
    expect(parseVersionInfo({}, 'android')).toBeNull();
    expect(
      parseVersionInfo({android: {latest: 'v2', min: '0.1.0', storeUrl: STORE}}, 'android'),
    ).toBeNull();
    expect(
      parseVersionInfo({android: {latest: '0.1.3', storeUrl: STORE}}, 'android'),
    ).toBeNull();
    expect(
      parseVersionInfo(
        {android: {latest: '0.1.3', min: '0.1.0', storeUrl: 'market://details?id=com.fourcut.app'}},
        'android',
      ),
    ).toBeNull();
  });
});
