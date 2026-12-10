import {Platform} from 'react-native';

/**
 * 광고를 켤지. false 면 광고 SDK 를 초기화하지 않고 광고 요청도 보내지 않는다.
 * 저장은 광고와 상관없이 그대로 된다.
 *
 * 운영 방법과 스토어에 내기 전에 할 일은 docs/ads.md 에 있다.
 */
export const ADS_ENABLED: boolean = true;

/**
 * 사진을 저장한 뒤 띄우는 전면 광고의 광고 단위 ID (AdMob 콘솔에서 만든다).
 *
 * 실제 광고는 릴리스 빌드에서만 요청한다. 개발 빌드(__DEV__)와 ID 가 없는
 * 플랫폼(null)은 구글이 공개한 테스트 광고 단위를 써서 "Test Ad" 만 뜬다.
 * 개발 중에 실제 광고를 누르면 무효 클릭으로 AdMob 계정이 정지될 수 있다.
 * 릴리스 빌드를 개인 폰에서 볼 때는 그 폰을 AdMob 콘솔의 테스트 기기로
 * 등록해 둔다.
 *
 * 앱 ID 는 app.json 에 있다. 광고 단위를 바꾸면 같은 앱의 것인지 확인한다.
 */
const SAVE_AD_UNIT_IDS: {android: string | null; ios: string | null} = {
  android: 'ca-app-pub-1119181476061378/1948935391',
  ios: 'ca-app-pub-1119181476061378/1334691873',
};

export const SAVE_AD_UNIT_ID: string | null = __DEV__
  ? null
  : Platform.OS === 'android'
  ? SAVE_AD_UNIT_IDS.android
  : SAVE_AD_UNIT_IDS.ios;
