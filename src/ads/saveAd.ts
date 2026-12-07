import mobileAds, {
  AdEventType,
  InterstitialAd,
  TestIds,
} from 'react-native-google-mobile-ads';

import {ADS_ENABLED, SAVE_AD_UNIT_ID} from '../config/ads';

/**
 * 사진을 저장한 뒤 띄우는 전면 광고.
 *
 * 전면 광고는 받아 오는 데 몇 초가 걸려서, 결과 화면에 들어올 때 미리 받아
 * 두고(preloadSaveAd) 저장이 끝난 뒤에 띄운다(showSaveAd). 광고가 아직 안
 * 왔거나 실패했으면 그냥 넘어간다. 광고 때문에 저장이 막히거나 늦어지면
 * 안 된다.
 *
 * ADS_ENABLED 가 false 면 두 함수 모두 아무것도 하지 않는다.
 */

let initializing: Promise<unknown> | null = null;
/** 미리 받아 둔(또는 받는 중인) 광고 */
let pending: InterstitialAd | null = null;
let loaded = false;

function initialize(): Promise<unknown> {
  if (!initializing) {
    // 초기화가 실패해도 광고만 안 나올 뿐이다.
    initializing = mobileAds()
      .initialize()
      .catch(() => {});
  }
  return initializing;
}

/** 다음에 띄울 광고를 받아 둔다. 이미 받아 뒀으면 아무것도 하지 않는다. */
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
    }
  });
  ad.addAdEventListener(AdEventType.ERROR, () => {
    // 못 받았다(광고 없음, 오프라인). 비워 두면 다음 기회에 다시 받는다.
    if (pending === ad) {
      pending = null;
      loaded = false;
    }
  });
  initialize().then(() => {
    if (pending === ad) {
      ad.load();
    }
  });
}

/**
 * 받아 둔 광고를 띄운다. 광고가 닫히면(또는 띄우지 못하면) 끝난다.
 * 받아 둔 광고가 없으면 바로 끝난다.
 */
export function showSaveAd(): Promise<void> {
  if (!ADS_ENABLED) {
    return Promise.resolve();
  }
  const ad = pending;
  if (!ad || !loaded) {
    preloadSaveAd();
    return Promise.resolve();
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
