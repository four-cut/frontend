/**
 * 업데이트 안내 창이 규칙대로 뜨는지 본다.
 *
 * - 필수: 닫을 수 없고 버튼이 하나다. 스토어에 다녀와도 그대로 떠 있다.
 * - 권장: "나중에" 를 누른 버전은 다시 권하지 않는다.
 * - 버전 정보를 못 받으면 아무것도 띄우지 않는다.
 */
import React from 'react';
import {AppState, BackHandler, Linking} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

import ko from '../../src/i18n/ko';
import UpdateDialog from '../../src/update/UpdateDialog';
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

let openSpy: jest.SpyInstance;
let appStateListener: ((state: string) => void) | undefined;
let backListener: (() => boolean | null | undefined) | undefined;
let app: ReactTestRenderer.ReactTestRenderer | undefined;

function Probe() {
  const prompt = useUpdatePrompt();
  return prompt ? <UpdateDialog {...prompt} /> : null;
}

async function launch() {
  await close();
  await ReactTestRenderer.act(async () => {
    app = ReactTestRenderer.create(<Probe />);
  });
}

async function close() {
  await ReactTestRenderer.act(async () => {
    app?.unmount();
  });
  app = undefined;
}

/** 화면에 보이는 글자. 창이 없으면 빈 배열이다. */
function texts(): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === 'string') {
      found.push(node);
    } else if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (node) {
      walk((node as {children: unknown}).children);
    }
  };
  walk(app?.toJSON());
  return found;
}

/** 창의 누르는 곳들. 맨 앞이 바깥 영역이다. */
function pressables() {
  return app!.root.findAll(
    node => node.props.accessibilityRole === 'button' && 'onPress' in node.props,
  );
}

/** 글자가 label 인 버튼을 누른다. */
async function press(label: string) {
  const button = pressables().find(
    candidate =>
      candidate.findAll(node => node.props.children === label).length > 0,
  );
  await ReactTestRenderer.act(async () => {
    button!.props.onPress();
  });
}

/** 창 바깥(맨 뒤에 깔린 영역)을 누른다. */
async function pressOutside() {
  await ReactTestRenderer.act(async () => {
    pressables()[0].props.onPress?.();
  });
}

async function pressBack() {
  let handled: boolean | null | undefined;
  await ReactTestRenderer.act(async () => {
    handled = backListener?.();
  });
  return handled;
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
  openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  appStateListener = undefined;
  backListener = undefined;
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((
    _type: string,
    listener: () => boolean,
  ) => {
    backListener = listener;
    return {remove: () => {}};
  }) as never);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    listener: (state: string) => void,
  ) => {
    appStateListener = listener;
    return {remove: () => {}};
  }) as never);
});

afterEach(async () => {
  await close();
  jest.restoreAllMocks();
});

const REQUIRED = {latest: '1.2.0', min: '1.1.0', storeUrl: STORE};
const OPTIONAL = {latest: '1.1.0', min: '0.5.0', storeUrl: STORE};

test('최신 버전이면 아무것도 띄우지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue({...OPTIONAL, latest: '1.0.0'});
  await launch();
  expect(texts()).toEqual([]);
});

test('버전 정보를 못 받으면 아무것도 띄우지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue(null);
  await launch();
  expect(texts()).toEqual([]);
});

test('필수: 버튼은 업데이트 하나, 누르면 스토어를 열고 창은 남는다', async () => {
  mockFetchVersionInfo.mockResolvedValue(REQUIRED);
  await launch();
  const shown = [
    ko.update.requiredTitle,
    ko.update.requiredBody,
    ko.update.update,
  ];
  expect(texts()).toEqual(shown);

  await press(ko.update.update);
  expect(openSpy).toHaveBeenCalledWith(STORE);
  expect(texts()).toEqual(shown);
});

test('필수: 바깥을 눌러도, 뒤로 가기를 눌러도 닫히지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue(REQUIRED);
  await launch();
  await pressOutside();
  expect(await pressBack()).toBe(true);
  expect(texts()).toContain(ko.update.requiredTitle);
});

test('필수: 돌아왔을 때 못 받으면 그대로 두고, 막을 이유가 없어지면 내린다', async () => {
  mockFetchVersionInfo.mockResolvedValue(REQUIRED);
  await launch();

  mockFetchVersionInfo.mockResolvedValue(null);
  await returnToApp();
  expect(texts()).toContain(ko.update.requiredTitle);

  mockFetchVersionInfo.mockResolvedValue({...REQUIRED, min: '0.5.0'});
  await returnToApp();
  expect(texts()).toEqual([]);
});

test('권장: 업데이트를 누르면 스토어를 열고 창을 닫는다', async () => {
  mockFetchVersionInfo.mockResolvedValue(OPTIONAL);
  await launch();
  await press(ko.update.update);
  expect(openSpy).toHaveBeenCalledWith(STORE);
  expect(texts()).toEqual([]);
});

test.each([
  ['"나중에"', () => press(ko.update.later)],
  ['바깥 누르기', pressOutside],
  ['뒤로 가기', pressBack],
])('권장: %s 로 닫은 버전은 다시 권하지 않는다', async (_name, dismiss) => {
  mockFetchVersionInfo.mockResolvedValue(OPTIONAL);
  await launch();
  expect(texts()).toEqual([
    ko.update.optionalTitle,
    ko.update.optionalBody,
    ko.update.later,
    ko.update.update,
  ]);

  await dismiss();
  expect(texts()).toEqual([]);
  expect(openSpy).not.toHaveBeenCalled();

  await launch();
  expect(texts()).toEqual([]);
});

test('권장: 더 새 버전이 나오면 다시 권한다', async () => {
  mockFetchVersionInfo.mockResolvedValue(OPTIONAL);
  await launch();
  await press(ko.update.later);

  mockFetchVersionInfo.mockResolvedValue({...OPTIONAL, latest: '1.2.0'});
  await launch();
  expect(texts()).toContain(ko.update.optionalTitle);
});

test('권장: 쓰는 도중 앱으로 돌아왔을 때는 띄우지 않는다', async () => {
  mockFetchVersionInfo.mockResolvedValue(null);
  await launch();

  mockFetchVersionInfo.mockResolvedValue(OPTIONAL);
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 60 * 60 * 1000);
  await returnToApp();
  expect(mockFetchVersionInfo).toHaveBeenCalledTimes(2);
  expect(texts()).toEqual([]);
});
