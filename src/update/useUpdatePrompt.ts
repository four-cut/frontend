import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, Linking} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {APP_VERSION} from '../config/appVersion';
import {fetchVersionInfo} from './fetchVersionInfo';
import {decideUpdate, type VersionInfo} from './updatePolicy';

/** "나중에" 를 누른 최신 버전. 같은 버전은 다시 권하지 않는다. */
const SKIPPED_KEY = 'fourcut.update.skippedVersion';

/** 앱으로 돌아올 때마다 다시 받지 않게 두는 간격. */
const RECHECK_MS = 60 * 60 * 1000;

function openStore(info: VersionInfo) {
  Linking.openURL(info.storeUrl).catch(() => {
    // 스토어를 못 열어도 할 수 있는 게 없다. 필수 안내는 그대로 떠 있다.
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

export type UpdatePrompt = {
  /** 필수 업데이트. 닫을 수 없다. */
  required: boolean;
  onUpdate: () => void;
  onLater: () => void;
};

type Shown = {required: boolean; info: VersionInfo};

/**
 * 새 버전이 있으면 띄울 안내를 돌려준다. 없으면 null 이다. 앱 최상단에서 한
 * 번만 부르고, 그리는 일은 UpdateDialog 가 한다.
 *
 * - 필수(지금 버전 < min): 닫을 수 없는 창. 스토어에 다녀와도 그대로 떠 있고,
 *   앱으로 돌아올 때마다 다시 확인해서 막을 이유가 없어졌으면 내린다.
 * - 권장(지금 버전 < latest): 앱을 켤 때 한 번. "나중에" 를 누르면 그 버전은
 *   다시 권하지 않고, 더 새 버전이 나오면 다시 권한다. 쓰는 도중(촬영 중일
 *   수 있다)에는 띄우지 않는다.
 */
export function useUpdatePrompt(): UpdatePrompt | null {
  const [shown, setShown] = useState<Shown | null>(null);
  const lastCheck = useRef(0);
  /** 필수 업데이트가 걸려 있다. 앱으로 돌아올 때마다 바로 다시 확인한다. */
  const requiredPending = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function check(onLaunch: boolean) {
      lastCheck.current = Date.now();
      const info = await fetchVersionInfo();
      // 못 받으면 떠 있던 안내도 그대로 둔다.
      if (cancelled || !info) {
        return;
      }
      const kind = decideUpdate(APP_VERSION, info);
      const wasRequired = requiredPending.current;
      requiredPending.current = kind === 'required';

      if (kind === 'required') {
        setShown({required: true, info});
        return;
      }
      if (wasRequired) {
        setShown(null);
      }

      if (kind === 'optional' && onLaunch) {
        if ((await readSkipped()) === info.latest || cancelled) {
          return;
        }
        setShown({required: false, info});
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

  const onUpdate = useCallback(() => {
    if (!shown) {
      return;
    }
    if (!shown.required) {
      setShown(null);
    }
    openStore(shown.info);
  }, [shown]);

  const onLater = useCallback(() => {
    if (!shown || shown.required) {
      return;
    }
    setShown(null);
    rememberSkipped(shown.info.latest);
  }, [shown]);

  return shown ? {required: shown.required, onUpdate, onLater} : null;
}
