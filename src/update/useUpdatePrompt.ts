import {useEffect, useRef} from 'react';
import {Alert, AppState, Linking} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {APP_VERSION} from '../config/appVersion';
import {getStrings} from '../i18n';
import {fetchVersionInfo} from './fetchVersionInfo';
import {decideUpdate, type VersionInfo} from './updatePolicy';

/** "나중에" 를 누른 최신 버전. 같은 버전은 다시 권하지 않는다. */
const SKIPPED_KEY = 'fourcut.update.skippedVersion';

/** 앱으로 돌아올 때마다 다시 받지 않게 두는 간격. */
const RECHECK_MS = 60 * 60 * 1000;

function openStore(info: VersionInfo) {
  Linking.openURL(info.storeUrl).catch(() => {
    // 스토어를 못 열어도 할 수 있는 게 없다. 필수 안내는 돌아오면 다시 뜬다.
  });
}

async function readSkipped(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(SKIPPED_KEY);
  } catch {
    return null;
  }
}

function rememberSkipped(version: string) {
  AsyncStorage.setItem(SKIPPED_KEY, version).catch(() => {
    // 저장에 실패하면 다음 실행 때 한 번 더 권할 뿐이다.
  });
}

/**
 * 새 버전이 있으면 업데이트를 안내한다. 앱 최상단에서 한 번만 부른다.
 *
 * - 필수(지금 버전 < min): 닫을 수 없는 창. 스토어에 다녀와도 아직 낮은
 *   버전이면 앱으로 돌아올 때 다시 띄운다.
 * - 권장(지금 버전 < latest): 앱을 켤 때 한 번. "나중에" 를 누르면 그 버전은
 *   다시 권하지 않고, 더 새 버전이 나오면 다시 권한다. 쓰는 도중(촬영 중일
 *   수 있다)에는 띄우지 않는다.
 */
export function useUpdatePrompt() {
  const showing = useRef(false);
  const lastCheck = useRef(0);
  /** 필수 업데이트가 걸려 있다. 앱으로 돌아올 때마다 바로 다시 확인한다. */
  const requiredPending = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function check(onLaunch: boolean) {
      if (showing.current) {
        return;
      }
      lastCheck.current = Date.now();
      const info = await fetchVersionInfo();
      if (cancelled || !info || showing.current) {
        return;
      }
      const kind = decideUpdate(APP_VERSION, info);
      const t = getStrings().update;

      requiredPending.current = kind === 'required';

      if (kind === 'required') {
        showing.current = true;
        Alert.alert(
          t.requiredTitle,
          t.requiredBody,
          [
            {
              text: t.update,
              onPress: () => {
                showing.current = false;
                openStore(info);
              },
            },
          ],
          {cancelable: false},
        );
        return;
      }

      if (kind === 'optional' && onLaunch) {
        if ((await readSkipped()) === info.latest || cancelled) {
          return;
        }
        showing.current = true;
        const later = () => {
          showing.current = false;
          rememberSkipped(info.latest);
        };
        Alert.alert(
          t.optionalTitle,
          t.optionalBody,
          [
            {text: t.later, style: 'cancel', onPress: later},
            {
              text: t.update,
              onPress: () => {
                showing.current = false;
                openStore(info);
              },
            },
          ],
          // 창 밖을 눌러 닫는 것도 "나중에" 로 친다.
          {cancelable: true, onDismiss: later},
        );
      }
    }

    check(true);

    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        return;
      }
      // 평소에는 한 시간에 한 번만 다시 받는다. 필수 업데이트가 걸려 있으면
      // 스토어에 다녀온 직후일 수 있으니 바로 다시 본다.
      const stale = Date.now() - lastCheck.current >= RECHECK_MS;
      if (requiredPending.current || stale) {
        check(false);
      }
    });

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);
}
