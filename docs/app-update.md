# 업데이트 안내 운영

앱은 켜질 때 `https://four-cut.github.io/frontend/app-version.json` 을 읽고,
자기 버전과 견줘 업데이트를 안내한다. 원본은 `docs/app-version.json` 이고,
고쳐서 main 에 합친 뒤 **main 을 release 로 올려야** GitHub Pages 로 배포된다
(몇 분 걸린다). main 에만 있으면 사용자에게 나가지 않는다. 절차는
[release-branch.md](release-branch.md).

```json
{
  "android": {"latest": "0.1.1", "min": "0.1.0", "storeUrl": "https://play.google.com/store/apps/details?id=com.fourcut.app"},
  "ios":     {"latest": "0.1.0", "min": "0.1.0", "storeUrl": "https://apps.apple.com/app/id6828482327"}
}
```

| 값 | 뜻 | 앱이 하는 일 |
| --- | --- | --- |
| `latest` | 스토어에서 받을 수 있는 최신 버전 | 이보다 낮으면 "새 버전이 나왔어요". "나중에" 를 누르면 그 버전은 다시 권하지 않는다. |
| `min` | 계속 써도 되는 가장 낮은 버전 | 이보다 낮으면 "업데이트가 필요해요". 닫을 수 없다. |
| `storeUrl` | 업데이트 버튼이 여는 주소 (`https://` 로 시작) | 없으면 그 플랫폼은 안내하지 않는다. |

## 언제 올리나

- **`latest`**: 새 버전이 스토어에서 **실제로 받아지는 걸 확인한 뒤**에 올린다.
  심사 중이거나 단계적 출시 중에 먼저 올리면, 안내를 눌러도 스토어에 업데이트가
  없다.
- **`min`**: 평소에는 건드리지 않는다. 아래 같은 때만 올린다.
  - 서버 API 가 바뀌어 예전 앱이 더는 동작하지 않을 때
  - 예전 버전에 사진이 깨지거나 저장이 안 되는 큰 버그가 있을 때
  - 보안·개인정보 문제가 있는 버전을 막아야 할 때
- iOS 는 App Store 에 나온 뒤 `storeUrl` 을
  `https://apps.apple.com/app/id<앱 ID>` 로 채운다. 그 전에는 `null` 로 둔다.

## 알아 둘 것

- 이 기능이 들어간 버전부터 안내가 뜬다. 그 전 버전(0.x)은 이 파일을
  읽지 않는다.
- 파일을 못 받거나(오프라인) 모양이 틀리면 앱은 아무것도 안내하지 않고 그대로
  쓴다. `__tests__/update/versionFile.test.ts` 가 모양을 검사한다.
- 앱 버전을 올릴 때는 `android/app/build.gradle`, iOS 프로젝트와 함께
  `src/config/appVersion.ts` 도 올린다. 안 맞으면 테스트가 깨진다.
