import {Platform} from 'react-native';

/**
 * 지금 빌드의 버전 이름. 업데이트 안내가 서버의 버전 정보와 견줄 때 쓴다.
 *
 * 네이티브에서 읽어 오는 라이브러리를 더 넣지 않고 여기에 적어 둔다. 대신
 * android/app/build.gradle 의 versionName, iOS 프로젝트의 MARKETING_VERSION 과
 * 다르면 테스트(__tests__/update/versionFile.test.js)가 깨진다. 버전을 올릴
 * 때 이 파일도 같이 올린다.
 */
export const APP_VERSIONS = {
  android: '1.0.0',
  ios: '1.0.0',
} as const;

export const APP_VERSION: string =
  Platform.OS === 'android' ? APP_VERSIONS.android : APP_VERSIONS.ios;

/**
 * 버전 정보 파일 주소. 원본은 docs/app-version.json 이고, release 에 합치면
 * .github/workflows/legal-pages.yml 이 GitHub Pages 로 내보낸다.
 * 운영 방법은 docs/app-update.md.
 */
export const VERSION_INFO_URL =
  'https://four-cut.github.io/frontend/app-version.json';
