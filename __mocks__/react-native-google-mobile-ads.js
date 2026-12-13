/**
 * jest 환경에는 광고 SDK 의 네이티브 모듈이 없다. 광고 하나를 흉내 내고,
 * 테스트가 이벤트(LOADED, CLOSED, ERROR)를 직접 일으킬 수 있게 한다.
 */
const AdEventType = {
  LOADED: 'loaded',
  ERROR: 'error',
  OPENED: 'opened',
  CLICKED: 'clicked',
  CLOSED: 'closed',
};

/** 지금까지 만든 광고들. 테스트가 꺼내서 이벤트를 일으킨다. */
const created = [];

function createAd(adUnitId, requestOptions) {
  const listeners = {};
  const ad = {
    adUnitId,
    requestOptions,
    load: jest.fn(),
    show: jest.fn(() => Promise.resolve()),
    addAdEventListener: jest.fn((type, listener) => {
      (listeners[type] = listeners[type] || []).push(listener);
      return () => {};
    }),
    /** 테스트용: 이벤트를 일으킨다. */
    emit: type => (listeners[type] || []).forEach(listener => listener()),
  };
  created.push(ad);
  return ad;
}

const initialize = jest.fn(() => Promise.resolve([]));

module.exports = {
  __esModule: true,
  default: () => ({initialize}),
  AdEventType,
  InterstitialAd: {createForAdRequest: jest.fn(createAd)},
  TestIds: {INTERSTITIAL: 'test-interstitial'},
  /** 테스트용 */
  __created: created,
  __initialize: initialize,
};
