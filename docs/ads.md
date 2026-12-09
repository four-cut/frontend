# 광고 (실험)

사진을 앨범에 저장한 뒤 전면 광고(AdMob Interstitial)를 한 번 띄운다.
`feat/ads-experiment` 브랜치에만 있고 main 에는 합치지 않았다.

## 켜고 끄기

`src/config/ads.ts` 의 `ADS_ENABLED`.

- `true`: 앱이 켜질 때 광고를 미리 받아 두고, 저장이 끝나면 띄운다. 저장할 때
  아직 받는 중이면 2초까지 기다린다. 그사이 공유·인쇄 창을 열었거나 화면을
  떠났으면 띄우지 않는다.
- `false`: 광고 SDK 를 초기화하지 않고 요청도 보내지 않는다. 다만 SDK 자체는
  앱에 들어 있다(용량, 광고 ID 권한). 완전히 빼려면 이 브랜치를 안 합치면 된다.

광고가 아직 안 왔거나(느린 네트워크) 못 받았으면(광고 없음, 오프라인) 그냥
넘어간다. 광고 때문에 저장이 막히거나 늦어지지 않는다.

## 지금 상태: 테스트 광고

- `app.json` 의 앱 ID 두 개는 구글이 공개한 **샘플 앱 ID** 다.
- 광고 단위 ID 는 비워 뒀다(`null`). 구글의 테스트 광고 단위를 써서 "Test Ad"
  가 뜨고 수익은 없다.
- 맞춤이 아닌 광고만 요청한다(`requestNonPersonalizedAdsOnly`).

## 실제 광고를 내려면

1. [AdMob](https://admob.google.com) 계정을 만들고 앱을 안드로이드·iOS 각각
   등록한다. 앱 ID(`ca-app-pub-…~…`)가 플랫폼마다 하나씩 나온다.
2. 플랫폼마다 "전면 광고" 광고 단위를 만든다. 광고 단위 ID(`ca-app-pub-…/…`).
3. `app.json` 의 `android_app_id`, `ios_app_id` 를 실제 앱 ID 로 바꾼다.
4. `src/config/ads.ts` 의 `SAVE_AD_UNIT_IDS` 에 광고 단위 ID 를 넣는다.
5. iOS 는 `cd ios && pod install` 을 다시 한다. 빌드할 때 스크립트가
   `app.json` 의 앱 ID 를 Info.plist 에 넣는다.

개발 중에는 실제 ID 로 뜬 광고를 누르지 않는다. 무효 클릭으로 계정이 정지될
수 있다. 실기기에서 실제 ID 를 시험하려면 그 기기를 AdMob 콘솔에 테스트 기기로
등록한다.

## 스토어에 내기 전에 할 일

- **Play Console**
  - 앱 콘텐츠 → "광고 포함" 을 "예" 로 바꾼다.
  - 광고 ID 선언: SDK 가 `com.google.android.gms.permission.AD_ID` 권한을
    넣는다. "광고 ID 사용: 예, 광고 목적" 으로 선언한다.
  - 데이터 보안 양식에 기기 ID·광고 데이터 수집(광고 목적, 제3자 공유)을 추가한다.
- **App Store Connect**
  - 앱 개인정보 보호(영양 성분표)에 광고 데이터를 추가한다.
  - 맞춤 광고를 하려면 추적 허용 창(ATT)과 `SKAdNetworkItems` 가 필요하다.
    `app.json` 에 `user_tracking_usage_description`, `sk_ad_network_items` 를
    넣고 광고를 요청하기 전에 권한을 묻는다. 지금은 맞춤이 아닌 광고만
    요청해서 넣지 않았다.
- **개인정보처리방침**(`docs/privacy-policy.md`): 광고 SDK(Google AdMob)가
  광고 ID·기기 정보를 수집한다는 내용과 Google 로의 제공을 적는다.
- **유럽 사용자**에게도 낼 거면 동의 창(UMP)을 붙여야 한다. 한국·일본만이면
  필수는 아니다.
- **app-ads.txt**: AdMob 이 요구한다. 개발자 웹사이트(스토어에 적은 주소)
  루트에 올린다.
- 정책: 전면 광고는 자연스러운 전환 지점에만 띄워야 한다. 저장이 끝난 직후는
  괜찮지만, 앱을 켜자마자 띄우거나 버튼을 누르려는 순간에 덮으면 정책
  위반이다.
