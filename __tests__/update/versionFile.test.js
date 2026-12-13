/**
 * 저장소에 있는 버전 값들이 서로 맞는지 본다.
 *
 * - src/config/appVersion.ts 는 네이티브 프로젝트의 버전과 같아야 한다.
 *   다르면 앱이 자기 버전을 틀리게 알고 업데이트 안내를 잘못 띄운다.
 * - docs/app-version.json 은 앱이 읽을 수 있는 모양이어야 한다. 이 파일은
 *   release 에 합치는 순간 모든 사용자에게 나간다.
 *
 * 파일을 직접 읽어야 해서 JS 로 둔다(프로젝트에 node 타입이 없다).
 */
const fs = require('fs');
const path = require('path');

const {APP_VERSIONS} = require('../../src/config/appVersion');
const {
  compareVersions,
  parseVersionInfo,
} = require('../../src/update/updatePolicy');

const root = path.join(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('안드로이드 버전이 build.gradle 과 같다', () => {
  const gradle = read('android/app/build.gradle');
  const versionName = /versionName\s+"([^"]+)"/.exec(gradle)?.[1];
  expect(APP_VERSIONS.android).toBe(versionName);
});

test('iOS 버전이 Xcode 프로젝트와 같다', () => {
  const project = read('ios/fourcut.xcodeproj/project.pbxproj');
  const versions = [...project.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map(
    match => match[1].trim(),
  );
  expect(versions.length).toBeGreaterThan(0);
  expect(new Set(versions)).toEqual(new Set([APP_VERSIONS.ios]));
});

describe('docs/app-version.json', () => {
  const file = JSON.parse(read('docs/app-version.json'));

  test.each(['android', 'ios'])('%s 항목의 모양이 맞다', os => {
    const entry = file[os];
    expect(entry).toBeDefined();
    // 스토어 주소가 아직 없는 플랫폼은 주소를 채웠다 치고 나머지를 본다.
    const filled = {
      ...file,
      [os]: {...entry, storeUrl: entry.storeUrl ?? 'https://example.com'},
    };
    expect(parseVersionInfo(filled, os)).not.toBeNull();
    // min 이 latest 보다 높으면 최신 버전을 깐 사람도 막힌다.
    expect(compareVersions(entry.min, entry.latest)).toBeLessThanOrEqual(0);
  });

  test.each(['android', 'ios'])('%s: 저장소의 앱 버전은 막히지 않는다', os => {
    expect(
      compareVersions(APP_VERSIONS[os], file[os].min),
    ).toBeGreaterThanOrEqual(0);
  });
});
