/**
 * 저장 광고. 광고는 저장을 막거나 늦추면 안 되고, 끄면 아무 일도 없어야 한다.
 */
type Mock = {
  __created: Array<{
    adUnitId: string;
    requestOptions: unknown;
    load: jest.Mock;
    show: jest.Mock;
    emit: (type: string) => void;
  }>;
  __initialize: jest.Mock;
  InterstitialAd: {createForAdRequest: jest.Mock};
};

/** 모듈이 광고 상태를 들고 있어서 테스트마다 새로 불러온다. */
function load(enabled: boolean, unitId: string | null = null) {
  jest.resetModules();
  jest.doMock('../../src/config/ads', () => ({
    ADS_ENABLED: enabled,
    SAVE_AD_UNIT_ID: unitId,
  }));
  const sdk = require('react-native-google-mobile-ads') as Mock;
  sdk.__created.length = 0;
  const saveAd =
    require('../../src/ads/saveAd') as typeof import('../../src/ads/saveAd');
  return {sdk, ...saveAd};
}

/** 초기화 같은 약속들이 풀리게 한 박자 쉰다. */
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test('꺼 두면 SDK 를 건드리지 않는다', async () => {
  const {sdk, preloadSaveAd, showSaveAd} = load(false);
  preloadSaveAd();
  await showSaveAd();
  await flush();
  expect(sdk.__initialize).not.toHaveBeenCalled();
  expect(sdk.InterstitialAd.createForAdRequest).not.toHaveBeenCalled();
});

test('미리 받을 때 초기화한 뒤 맞춤이 아닌 테스트 광고를 요청한다', async () => {
  const {sdk, preloadSaveAd} = load(true);
  preloadSaveAd();
  await flush();
  expect(sdk.__initialize).toHaveBeenCalledTimes(1);
  expect(sdk.__created).toHaveLength(1);
  expect(sdk.__created[0].adUnitId).toBe('test-interstitial');
  expect(sdk.__created[0].requestOptions).toEqual({
    requestNonPersonalizedAdsOnly: true,
  });
  expect(sdk.__created[0].load).toHaveBeenCalledTimes(1);

  // 이미 받아 뒀으면 또 요청하지 않는다.
  preloadSaveAd();
  expect(sdk.__created).toHaveLength(1);
});

test('실제 광고 단위 ID 를 넣으면 그걸로 요청한다', async () => {
  const {sdk, preloadSaveAd} = load(true, 'ca-app-pub-1/2');
  preloadSaveAd();
  expect(sdk.__created[0].adUnitId).toBe('ca-app-pub-1/2');
});

test('받아 둔 광고를 띄우고, 닫히면 끝난다. 다음 광고를 미리 받는다', async () => {
  const {sdk, preloadSaveAd, showSaveAd} = load(true);
  preloadSaveAd();
  await flush();
  const ad = sdk.__created[0];
  ad.emit('loaded');

  let done = false;
  const shown = showSaveAd().then(() => {
    done = true;
  });
  await flush();
  expect(ad.show).toHaveBeenCalledTimes(1);
  expect(done).toBe(false);

  ad.emit('closed');
  await shown;
  expect(done).toBe(true);
  expect(sdk.__created).toHaveLength(2);
});

test('광고가 아직 안 왔으면 기다리지 않고 넘어간다', async () => {
  const {sdk, preloadSaveAd, showSaveAd} = load(true);
  preloadSaveAd();
  await flush();
  await showSaveAd();
  expect(sdk.__created[0].show).not.toHaveBeenCalled();
});

test('광고를 못 받았으면 넘어가고, 다음에 다시 받는다', async () => {
  const {sdk, preloadSaveAd, showSaveAd} = load(true);
  preloadSaveAd();
  await flush();
  sdk.__created[0].emit('error');

  await showSaveAd();
  expect(sdk.__created[0].show).not.toHaveBeenCalled();
  // 넘어가면서 새로 요청했다.
  expect(sdk.__created).toHaveLength(2);
});

test('띄우다 실패해도 끝난다', async () => {
  const {sdk, preloadSaveAd, showSaveAd} = load(true);
  preloadSaveAd();
  await flush();
  const ad = sdk.__created[0];
  ad.emit('loaded');
  ad.show.mockRejectedValueOnce(new Error('not ready'));
  await expect(showSaveAd()).resolves.toBeUndefined();
});
