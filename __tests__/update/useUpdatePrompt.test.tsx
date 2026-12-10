/**
 * 업데이트 안내 창이 규칙대로 뜨는지 본다.
 *
 * - 필수: 닫을 수 없고 버튼이 하나다. 앱으로 돌아오면 다시 뜬다.
 * - 권장: "나중에" 를 누른 버전은 다시 권하지 않는다.
 * - 버전 정보를 못 받으면 아무것도 띄우지 않는다.
 */
import React from 'react';
import {Alert, AppState, Linking} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

import ko from '../../src/i18n/ko';
import {useUpdatePrompt} from '../../src/update/useUpdatePrompt';
import type {VersionInfo} from '../../src/update/updatePolicy';

const STORE = 'https://play.google.com/store/apps/details?id=com.fourcut.app';

const mockFetchVersionInfo = jest.fn<Promise<VersionInfo | null>, []>();
jest.mock('../../src/update/fetchVersionInfo', () => ({
  fetchVersionInfo: () => mockFetchVersionInfo(),
}));
// 지금 빌드를 1.0.0 으로 고정한다.
jest.mock('../../src/config/appVersion', () => ({APP_VERSION: '1.0.0'}));

const store = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {getItem: jest.fn(), setItem: jest.fn()},
}));

type Button = {text?: string; onPress?: () => void};
let alertSpy: jest.SpyInstance;
let openSpy: jest.SpyInstance;
let appStateListener: ((state: string) => void) | undefined;

function Probe() {
  useUpdatePrompt();
  return null;
}

async function launch() {
  await ReactTestRenderer.act(async () => {
    ReactTestRenderer.create(<Probe />);
  });
}

/** 마지막으로 뜬 창의 버튼을 누른다. */
async function press(label: string) {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as Button[];
  const button = buttons.find(candidate => candidate.text === label);
  await ReactTestRenderer.act(async () => {
    button?.onPress?.();
  });
}

async function returnToApp() {
  await ReactTestRenderer.act(async () => {
    appStateListener?.('background');
    appStateListener?.('active');
  });
}

beforeEach(() => {
  // RN 의 jest 설정이 Linking 을 이미 목으로 깔아 둬서, spyOn 이 같은 목을
  // 돌려주고 호출 기록이 테스트 사이에 쌓인다.
  jest.clearAllMocks();
  store.clear();
  mockFetchVersionInfo.mockReset();
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
    store.has(key) ? store.get(key) : null,
  );
  (AsyncStorage.setItem as jest.Mock).mockImplementation(
    async (key: string, value: string) => {
      store.set(key, value);
    },
  );
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  appStateListener = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    listener: (state: string) => void,
  ) => {
    appStateListener = listener;
    return {remove: () => {}};
  }) as never);
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('최신 버전이면 아무것도 띄우지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.0.0',
    min: '0.5.0',
    storeUrl: STORE,
  });
  await launch();
  expect(alertSpy).not.toHaveBeenCalled();
});

test('버전 정보를 못 받으면 아무것도 띄우지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue(null);
  await launch();
  expect(alertSpy).not.toHaveBeenCalled();
});

test('필수: 닫을 수 없는 창에 버튼 하나, 누르면 스토어를 연다', async () => {
  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.2.0',
    min: '1.1.0',
    storeUrl: STORE,
  });
  await launch();

  expect(alertSpy).toHaveBeenCalledTimes(1);
  const [title, , buttons, options] = alertSpy.mock.calls[0];
  expect(title).toBe(ko.update.requiredTitle);
  expect(buttons).toHaveLength(1);
  expect(options).toEqual({cancelable: false});

  await press(ko.update.update);
  expect(openSpy).toHaveBeenCalledWith(STORE);
});

test('필수: 업데이트하지 않고 돌아오면 다시 뜬다', async () => {
  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.2.0',
    min: '1.1.0',
    storeUrl: STORE,
  });
  await launch();
  await press(ko.update.update);

  await returnToApp();
  expect(alertSpy).toHaveBeenCalledTimes(2);
});

test('필수: 창이 떠 있는 동안에는 겹쳐 띄우지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.2.0',
    min: '1.1.0',
    storeUrl: STORE,
  });
  await launch();
  await returnToApp();
  expect(alertSpy).toHaveBeenCalledTimes(1);
});

test('권장: "나중에" 를 누른 버전은 다음 실행 때 다시 권하지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.1.0',
    min: '0.5.0',
    storeUrl: STORE,
  });
  await launch();
  expect(alertSpy).toHaveBeenCalledTimes(1);
  expect(alertSpy.mock.calls[0][0]).toBe(ko.update.optionalTitle);
  expect(alertSpy.mock.calls[0][2]).toHaveLength(2);

  await press(ko.update.later);
  expect(openSpy).not.toHaveBeenCalled();

  await launch();
  expect(alertSpy).toHaveBeenCalledTimes(1);
});

test('권장: 더 새 버전이 나오면 다시 권한다', async () => {
  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.1.0',
    min: '0.5.0',
    storeUrl: STORE,
  });
  await launch();
  await press(ko.update.later);

  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.2.0',
    min: '0.5.0',
    storeUrl: STORE,
  });
  await launch();
  expect(alertSpy).toHaveBeenCalledTimes(2);
});

test('권장: 쓰는 도중 앱으로 돌아왔을 때는 띄우지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue(null);
  await launch();

  mockFetchVersionInfo.mockResolvedValue({
    latest: '1.1.0',
    min: '0.5.0',
    storeUrl: STORE,
  });
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 60 * 60 * 1000);
  await returnToApp();
  expect(mockFetchVersionInfo).toHaveBeenCalledTimes(2);
  expect(alertSpy).not.toHaveBeenCalled();
});
