import {AppState} from 'react-native';
import mobileAds, {
  AdEventType,
  InterstitialAd,
  TestIds,
} from 'react-native-google-mobile-ads';

import {ADS_ENABLED, SAVE_AD_UNIT_ID} from '../config/ads';

/**
 * 사진을 저장한 뒤 띄우는 전면 광고.
 *
 * 전면 광고는 받아 오는 데 몇 초가 걸린다. 결과 화면에서 받기 시작하면 바로
 * 저장을 누르는 사람에게는 늦어서, 앱이 켜질 때 미리 받아 둔다
 * (preloadSaveAd). 저장이 끝났을 때 아직 받는 중이면 조금만 기다리고, 그래도
 * 안 오면 넘어간다(showSaveAd). 광고 때문에 저장이 막히면 안 된다.
 *
 * ADS_ENABLED 가 false 면 두 함수 모두 아무것도 하지 않는다.
 */

/** 저장이 끝난 뒤 받는 중인 광고를 기다리는 최대 시간 */
export const LOAD_WAIT_MS = 2000;

let initializing: Promise<unknown> | null = null;
/** 미리 받아 둔(또는 받는 중인) 광고 */
let pending: InterstitialAd | null = null;
let loaded = false;
/** 받는 중인 광고를 기다리는 쪽. 받았거나 실패하면 불러 준다. */
let waiters: Array<() => void> = [];

function notifyWaiters() {
  const current = waiters;
  waiters = [];
  current.forEach(wake => wake());
}

function initialize(): Promise<unknown> {
  if (!initializing) {
    // 초기화가 실패해도 광고만 안 나올 뿐이다.
    initializing = mobileAds()
      .initialize()
      .catch(() => {});
  }
  return initializing;
}

/** 다음에 띄울 광고를 받아 둔다. 이미 받아 뒀거나 받는 중이면 아무것도 하지 않는다. */
export function preloadSaveAd(): void {
  if (!ADS_ENABLED || pending) {
    return;
  }
  const ad = InterstitialAd.createForAdRequest(
    SAVE_AD_UNIT_ID ?? TestIds.INTERSTITIAL,
    // 맞춤 광고는 추적 동의(iOS ATT, 유럽 동의 창)를 받아야 한다. 그 절차를
    // 넣기 전까지는 맞춤이 아닌 광고만 요청한다.
    {requestNonPersonalizedAdsOnly: true},
  );
  pending = ad;
  loaded = false;
  ad.addAdEventListener(AdEventType.LOADED, () => {
    if (pending === ad) {
      loaded = true;
      notifyWaiters();
    }
  });
  ad.addAdEventListener(AdEventType.ERROR, error => {
    // 못 받았다(광고 없음, 오프라인). 비워 두면 다음 기회에 다시 받는다.
    // 릴리스 빌드에서도 기기 로그(Xcode 콘솔, logcat)에 남아서 원인을 본다.
    // "no-fill" 이면 줄 광고가 없는 것, "invalid-request" 면 ID·설정 문제다.
    console.warn('[ads] 저장 광고를 받지 못했다:', error?.code ?? error);
    if (pending === ad) {
      pending = null;
      loaded = false;
      notifyWaiters();
    }
  });
  initialize().then(() => {
    if (pending === ad) {
      ad.load();
    }
  });
}

/**
 * 공유·인쇄 창 같은 다른 화면에 가려졌는지. 상태를 아직 모르면(앱이 막
 * 켜졌을 때 등) 가려지지 않은 걸로 본다.
 */
function isCovered(): boolean {
  const state = AppState.currentState;
  return state === 'background' || state === 'inactive';
}

/** 받는 중인 광고가 오거나 실패하거나 ms 가 지날 때까지 기다린다. */
function waitForLoad(ms: number): Promise<void> {
  return new Promise<void>(resolve => {
    const done = () => {
      clearTimeout(timer);
      waiters = waiters.filter(wake => wake !== done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    waiters.push(done);
  });
}

/**
 * 받아 둔 광고를 띄운다. 광고가 닫히면(또는 띄우지 못하면) 끝난다.
 *
 * 아직 받는 중이면 LOAD_WAIT_MS 까지만 기다린다. 기다리는 동안 사용자가
 * 다른 걸 했으면(공유·인쇄 창을 열었거나 화면을 떠났으면) 띄우지 않는다.
 * 하던 일 위로 광고가 튀어나오면 안 된다. stillWanted 가 false 를 돌려주거나
 * 앱이 다른 창에 가려졌으면 넘어간다.
 */
export async function showSaveAd(
  stillWanted: () => boolean = () => true,
): Promise<void> {
  if (!ADS_ENABLED) {
    return;
  }
  if (!pending) {
    preloadSaveAd();
  }
  if (!loaded) {
    await waitForLoad(LOAD_WAIT_MS);
    if (!stillWanted() || isCovered()) {
      return;
    }
  }
  const ad = pending;
  if (!ad || !loaded) {
    // 끝내 못 받았다. 받는 중인 광고는 그대로 두고 다음 저장 때 쓴다.
    return;
  }
  // 전면 광고는 한 번만 띄울 수 있다.
  pending = null;
  loaded = false;

  return new Promise<void>(resolve => {
    let finished = false;
    const finish = () => {
      if (finished) {
        return;
      }
      finished = true;
      // 다음 저장 때 쓸 광고를 미리 받아 둔다.
      preloadSaveAd();
      resolve();
    };
    ad.addAdEventListener(AdEventType.CLOSED, finish);
    ad.addAdEventListener(AdEventType.ERROR, finish);
    ad.show().catch(finish);
  });
}
