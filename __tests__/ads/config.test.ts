/**
 * 개발 빌드는 실제 광고를 요청하면 안 된다. 개발 중에 실제 광고를 누르면
 * 무효 클릭으로 AdMob 계정이 정지될 수 있다.
 */
test('개발 빌드에서는 실제 광고 단위 대신 테스트 광고를 쓴다', () => {
  expect(__DEV__).toBe(true);
  const {SAVE_AD_UNIT_ID} = require('../../src/config/ads');
  expect(SAVE_AD_UNIT_ID).toBeNull();
});

test('app.json 의 앱 ID 는 AdMob 형식이다', () => {
  const app = require('../../app.json');
  const ids = app['react-native-google-mobile-ads'];
  expect(ids.android_app_id).toMatch(/^ca-app-pub-\d{16}~\d{10}$/);
  expect(ids.ios_app_id).toMatch(/^ca-app-pub-\d{16}~\d{10}$/);
});
