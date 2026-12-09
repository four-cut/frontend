# main 과 release

| 브랜치 | 역할 | 규칙 |
| --- | --- | --- |
| `main` | 개발. 기능·수정 PR 을 합친다. | PR 로만 합친다. 강제 푸시·삭제 금지. |
| `release` | **여기 들어온 것만 사용자에게 공개된다.** | PR 로만 합친다. 다른 팀원 1명 승인 필요. 강제 푸시·삭제 금지. |

규칙은 관리자에게도 똑같이 적용된다.

## release 에 들어오면 공개되는 것

`.github/workflows/legal-pages.yml` 이 release 를 보고 GitHub Pages 에 올린다.

- 개인정보처리방침, 이용약관, 고객 지원 페이지 (`docs/*.md` 세 개)
- 앱 버전 정보 `docs/app-version.json` → 업데이트 안내 ([app-update.md](app-update.md))

앱 자체는 어느 브랜치에서도 자동으로 스토어에 나가지 않는다. 스토어에 올리는
빌드는 사람이 만들어 올린다.

## 공개하는 법

1. 바꿀 내용을 평소처럼 PR 로 main 에 합친다.
2. **base: `release` ← compare: `main`** 으로 PR 을 연다.
3. 다른 팀원이 승인하면 합친다. **"Create a merge commit"** 으로 합친다.
   Squash 나 Rebase 로 합치면 release 가 main 과 다른 커밋을 갖게 되어 다음
   PR 부터 충돌이 난다.
4. Actions 탭에서 "Legal pages" 가 끝나면 공개된 것이다.

release 에 직접 커밋하지 않는다. 항상 main 을 거친다.

## 새 버전을 낼 때 순서

1. main 에서 버전을 올리고 빌드해 스토어에 올린다.
2. 스토어에서 새 버전이 실제로 받아지는 걸 확인한다.
3. main 에 `docs/app-version.json` 의 `latest` 를 올리는 PR 을 합친다.
4. main → release PR 을 열어 승인받고 합친다. 이때부터 업데이트 안내가 뜬다.

4번을 잊으면 안내가 안 나간다.
