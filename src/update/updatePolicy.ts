/**
 * 업데이트를 안내할지 정하는 규칙. 화면·네트워크와 떼어 둬서 테스트하기 쉽다.
 *
 *   지금 버전 < min     → 'required'  닫을 수 없는 안내. 업데이트해야 쓸 수 있다.
 *   지금 버전 < latest  → 'optional'  "나중에" 를 누를 수 있는 안내.
 *   그 밖               → 'none'
 */

export type VersionInfo = {
  /** 스토어에 올라가 있는 최신 버전 */
  latest: string;
  /** 이보다 낮으면 더 쓸 수 없게 막는 버전 */
  min: string;
  /** 업데이트 버튼이 여는 스토어 주소 */
  storeUrl: string;
};

export type UpdateKind = 'none' | 'optional' | 'required';

/** "0.1.3" 같은 버전을 숫자 단위로 견준다. a 가 낮으면 음수, 같으면 0. */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.');
  const right = b.split('.');
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    // 자리가 모자라면 0 으로 본다("0.1" = "0.1.0"). 숫자가 아닌 조각도 0 이다.
    const l = parseInt(left[i] ?? '0', 10) || 0;
    const r = parseInt(right[i] ?? '0', 10) || 0;
    if (l !== r) {
      return l - r;
    }
  }
  return 0;
}

const VERSION = /^\d+(\.\d+)*$/;

function isVersion(value: unknown): value is string {
  return typeof value === 'string' && VERSION.test(value);
}

/**
 * 받은 JSON 에서 이 플랫폼 몫을 꺼낸다. 모양이 조금이라도 다르면 null 이다.
 *
 * 파일을 잘못 고쳐 올렸을 때 모든 사용자에게 엉뚱한 안내가 뜨는 것보다,
 * 안내가 안 뜨는 편이 낫다.
 */
export function parseVersionInfo(
  json: unknown,
  os: string,
): VersionInfo | null {
  if (typeof json !== 'object' || json === null) {
    return null;
  }
  const entry = (json as Record<string, unknown>)[os];
  if (typeof entry !== 'object' || entry === null) {
    return null;
  }
  const {latest, min, storeUrl} = entry as Record<string, unknown>;
  if (!isVersion(latest) || !isVersion(min)) {
    return null;
  }
  // 보낼 곳이 없으면 안내해도 할 수 있는 게 없다.
  if (typeof storeUrl !== 'string' || !/^https:\/\//.test(storeUrl)) {
    return null;
  }
  return {latest, min, storeUrl};
}

export function decideUpdate(current: string, info: VersionInfo): UpdateKind {
  if (compareVersions(current, info.min) < 0) {
    return 'required';
  }
  if (compareVersions(current, info.latest) < 0) {
    return 'optional';
  }
  return 'none';
}
