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

describe('저장할 때 광고가 아직 받는 중이면', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('잠깐 기다렸다가 오면 띄운다', async () => {
    const {sdk, preloadSaveAd, showSaveAd} = load(true);
    preloadSaveAd();
    await Promise.resolve();
    const ad = sdk.__created[0];

    const shown = showSaveAd();
    jest.advanceTimersByTime(500);
    ad.emit('loaded');
    await Promise.resolve();
    await Promise.resolve();
    expect(ad.show).toHaveBeenCalledTimes(1);
    ad.emit('closed');
    await shown;
  });

  test('기다려도 안 오면 넘어가고, 받는 중인 광고는 다음에 쓴다', async () => {
    const {sdk, preloadSaveAd, showSaveAd, LOAD_WAIT_MS} = load(true);
    preloadSaveAd();
    await Promise.resolve();
    const ad = sdk.__created[0];

    const shown = showSaveAd();
    jest.advanceTimersByTime(LOAD_WAIT_MS);
    await shown;
    expect(ad.show).not.toHaveBeenCalled();
    expect(sdk.__created).toHaveLength(1);

    // 늦게 왔다. 다음 저장 때는 기다리지 않고 바로 띄운다.
    ad.emit('loaded');
    const next = showSaveAd();
    await Promise.resolve();
    expect(ad.show).toHaveBeenCalledTimes(1);
    ad.emit('closed');
    await next;
  });

  test('기다리는 사이 화면을 떠났으면 띄우지 않는다', async () => {
    const {sdk, preloadSaveAd, showSaveAd} = load(true);
    preloadSaveAd();
    await Promise.resolve();
    const ad = sdk.__created[0];

    let wanted = true;
    const shown = showSaveAd(() => wanted);
    wanted = false;
    ad.emit('loaded');
    await shown;
    expect(ad.show).not.toHaveBeenCalled();
  });

  test('기다리는 사이 공유·인쇄 창으로 앱이 가려졌으면 띄우지 않는다', async () => {
    const {sdk, preloadSaveAd, showSaveAd} = load(true);
    // load() 가 모듈을 새로 불러오므로 그 뒤에 꺼내야 saveAd 와 같은 것을 본다.
    const {AppState} = require('react-native');
    preloadSaveAd();
    await Promise.resolve();
    const ad = sdk.__created[0];

    const shown = showSaveAd();
    const before = AppState.currentState;
    AppState.currentState = 'background';
    try {
      ad.emit('loaded');
      await shown;
      expect(ad.show).not.toHaveBeenCalled();
    } finally {
      AppState.currentState = before;
    }
  });
});

test('광고를 못 받았으면 다시 요청하고, 그것도 못 받으면 넘어간다', async () => {
  const {sdk, preloadSaveAd, showSaveAd} = load(true);
  preloadSaveAd();
  await flush();
  sdk.__created[0].emit('error');

  const shown = showSaveAd();
  await flush();
  // 저장하면서 새로 요청했다.
  expect(sdk.__created).toHaveLength(2);
  sdk.__created[1].emit('error');
  await shown;
  expect(sdk.__created[0].show).not.toHaveBeenCalled();
  expect(sdk.__created[1].show).not.toHaveBeenCalled();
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
