import React, {useEffect, useState} from 'react';
import {StatusBar} from 'react-native';
import {DefaultTheme, NavigationContainer} from '@react-navigation/native';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import RootNavigator from './src/navigation/RootNavigator';
import {preloadSaveAd} from './src/ads/saveAd';
import {AuthProvider} from './src/auth';
import {initLocale} from './src/i18n';
import {colors} from './src/theme';
import UpdateDialog from './src/update/UpdateDialog';
import {useUpdatePrompt} from './src/update/useUpdatePrompt';

/**
 * 네비게이터가 화면 뒤에 까는 바탕. 기본 테마는 #F2F2F2 라서 화면 전환 중이나
 * 화면이 다 덮지 못한 틈으로 다른 회색이 비친다. 앱 바탕색에 맞춘다.
 */
const navigationTheme = {
  ...DefaultTheme,
  colors: {...DefaultTheme.colors, background: colors.background},
};

export default function App() {
  // 저장해 둔 언어를 읽기 전에 화면을 그리면, 일본어 기기에서 한국어가
  // 한 번 번쩍였다가 바뀐다. 읽는 동안은 네이티브 스플래시가 그대로 떠 있다.
  const [ready, setReady] = useState(false);

  // 새 버전이 있으면 안내한다. 창은 언어를 읽은 뒤(ready)에만 그려진다.
  const updatePrompt = useUpdatePrompt();

  useEffect(() => {
    initLocale().finally(() => setReady(true));
  }, []);

  // 저장 광고는 받는 데 몇 초 걸린다. 결과 화면에서 받기 시작하면 바로
  // 저장하는 사람에게는 늦어서 앱이 켜질 때 받아 둔다. 꺼 두면 아무것도 안 한다.
  useEffect(() => {
    preloadSaveAd();
  }, []);

  if (!ready) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <AuthProvider>
        <NavigationContainer theme={navigationTheme}>
          <RootNavigator />
        </NavigationContainer>
      </AuthProvider>
      {updatePrompt ? <UpdateDialog {...updatePrompt} /> : null}
    </SafeAreaProvider>
  );
}
