import {Platform} from 'react-native';

import {VERSION_INFO_URL} from '../config/appVersion';
import {parseVersionInfo, type VersionInfo} from './updatePolicy';

/** 버전 확인은 앱을 쓰는 데 꼭 필요한 게 아니라서 오래 기다리지 않는다. */
const TIMEOUT_MS = 5000;

/**
 * 버전 정보를 받아 온다. 못 받으면 null 이다.
 *
 * 오프라인이거나 파일이 깨져 있어도 앱은 그대로 써야 하므로 던지지 않는다.
 */
export async function fetchVersionInfo(): Promise<VersionInfo | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(VERSION_INFO_URL, {
      signal: controller.signal,
      headers: {'Cache-Control': 'no-cache'},
    });
    if (!response.ok) {
      return null;
    }
    return parseVersionInfo(await response.json(), Platform.OS);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
