import React, {useEffect, useRef} from 'react';
import {
  Animated,
  BackHandler,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import {images} from '../assets';
import {Text} from '../components/AppText';
import {useT} from '../i18n';
import {colors, fonts} from '../theme';

type Props = {
  /** 필수 업데이트. "나중에" 가 없고 뒤로 가기·바깥 누르기로도 안 닫힌다. */
  required: boolean;
  onUpdate: () => void;
  onLater: () => void;
};

/**
 * 업데이트 안내 창. 설정·이름 입력 창과 같은 모양이다.
 *
 * Modal 을 쓰지 않고 앱 맨 위에 덮는 View 로 둔다. iOS 는 다른 Modal(설정
 * 창 등)이 떠 있을 때 새 Modal 을 못 띄우고 조용히 넘어가는 일이 있어서,
 * 필수 안내가 빠질 수 있다. View 로 두면 그 창을 닫는 순간 보인다.
 */
export default function UpdateDialog({required, onUpdate, onLater}: Props) {
  const t = useT();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [opacity]);

  // 안드로이드 뒤로 가기. 뒤 화면이 대신 닫히지 않게 여기서 받는다.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (!required) {
          onLater();
        }
        return true;
      },
    );
    return () => subscription.remove();
  }, [required, onLater]);

  return (
    <Animated.View
      accessibilityViewIsModal
      style={[styles.overlay, {opacity}]}>
      {/* 필수일 때도 깔아 둔다. 뒤 화면이 눌리지 않게 막는다. */}
      <Pressable
        accessible={!required}
        accessibilityRole="button"
        accessibilityLabel={t.update.later}
        onPress={required ? undefined : onLater}
        style={styles.backdrop}
      />
      <View pointerEvents="box-none" style={styles.center}>
        <View style={styles.dialog}>
          <Image
            source={images.logo}
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={styles.title}>
            {required ? t.update.requiredTitle : t.update.optionalTitle}
          </Text>
          <Text style={styles.body}>
            {required ? t.update.requiredBody : t.update.optionalBody}
          </Text>

          <View style={styles.actions}>
            {required ? null : (
              <Pressable
                accessibilityRole="button"
                onPress={onLater}
                style={({pressed}) => [
                  styles.button,
                  styles.later,
                  pressed && styles.pressed,
                ]}>
                <Text style={[styles.label, styles.laterLabel]}>
                  {t.update.later}
                </Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={onUpdate}
              style={({pressed}) => [
                styles.button,
                styles.update,
                pressed && styles.pressed,
              ]}>
              <Text style={[styles.label, styles.updateLabel]}>
                {t.update.update}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  dialog: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    // 밝은 바탕 위에 흰 창이라 그림자가 없으면 떠 보이지 않는다.
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {width: 0, height: 8},
    elevation: 8,
  },
  // 그림 파일 둘레에 여백이 15% 씩 있어서 보이는 크기는 이보다 작다.
  logo: {
    width: 120,
    height: 120,
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    textAlign: 'center',
    includeFontPadding: false,
  },
  body: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fonts.regular,
    color: colors.textMuted,
    textAlign: 'center',
    includeFontPadding: false,
  },
  actions: {
    marginTop: 20,
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  later: {
    backgroundColor: colors.surfaceMuted,
  },
  update: {
    backgroundColor: colors.button,
  },
  pressed: {
    opacity: 0.6,
  },
  label: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    includeFontPadding: false,
  },
  laterLabel: {
    color: colors.textPrimary,
  },
  updateLabel: {
    color: colors.white,
  },
});
