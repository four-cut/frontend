import {Platform} from 'react-native';

/**
 * 광고를 켤지. false 면 광고 SDK 를 초기화하지 않고 광고 요청도 보내지 않는다.
 * 저장은 광고와 상관없이 그대로 된다.
 *
 * 실험용이다. 스토어에 내기 전에 할 일은 docs/ads.md 에 있다.
 */
export const ADS_ENABLED: boolean = true;

/**
 * 사진을 저장한 뒤 띄우는 전면 광고의 광고 단위 ID (AdMob 콘솔에서 만든다).
 *
 * null 이면 구글이 공개한 테스트 광고 단위를 쓴다. "Test Ad" 가 뜨고 수익은
 * 없다. 개발 중에 실제 ID 로 광고를 누르면 계정이 정지될 수 있으니, 실제 ID 는
 * 내보내기 직전에 넣는다.
 *
 * app.json 의 앱 ID(android_app_id, ios_app_id)도 지금은 구글 샘플 값이다.
 * 실제 광고 단위 ID 를 넣을 때 같이 바꿔야 한다.
 */
const SAVE_AD_UNIT_IDS: {android: string | null; ios: string | null} = {
  android: null,
  ios: null,
};

export const SAVE_AD_UNIT_ID: string | null =
  Platform.OS === 'android' ? SAVE_AD_UNIT_IDS.android : SAVE_AD_UNIT_IDS.ios;
