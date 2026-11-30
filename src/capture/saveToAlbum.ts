import {PermissionsAndroid, Platform} from 'react-native';
import {CameraRoll} from '@react-native-camera-roll/camera-roll';
import {getStrings} from '../i18n';

/** 저장물이 모이는 앨범 이름. */
export const ALBUM_NAME = '찍고갈래';

/**
 * API 29 부터는 scoped storage 라 앨범에 쓰는 데 권한이 필요 없다.
 * 그 아래에서만 WRITE_EXTERNAL_STORAGE 를 받는다.
 */
async function ensureWritePermission(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  if (Number(Platform.Version) >= 29) {
    return true;
  }

  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/**
 * 합성한 스트립과 촬영 세션 영상을 앨범에 저장한다. (SR-07)
 *
 * 영상은 없을 수도 있다. 녹화가 실패했거나 아직 배속 변환이 끝나지 않았으면
 * 사진만 저장하고 넘어간다. 사진이라도 남기는 편이 낫다. 영상은 준비된 뒤
 * saveVideoToAlbum 으로 따로 저장할 수 있다.
 *
 * 이미 앨범에 넣은 영상이면 videoUri 를 null 로 넘긴다 — 프레임을 바꿔 사진을
 * 다시 저장할 때 같은 영상이 두 번 들어가지 않게.
 *
 * @returns 실제로 저장한 항목
 */
export async function saveToAlbum(
  stripUri: string,
  videoUri: string | null,
): Promise<{photo: boolean; video: boolean}> {
  if (!stripUri.startsWith('file://')) {
    throw new Error(getStrings().errors.noSaveTarget);
  }

  if (!(await ensureWritePermission())) {
    throw new Error(getStrings().errors.noSavePermission);
  }

  await saveAsset(stripUri, 'photo');

  let video = false;
  if (videoUri) {
    try {
      await saveAsset(videoUri, 'video');
      video = true;
    } catch {
      // 사진은 이미 저장됐다. 영상 실패로 전체를 실패로 만들지 않는다.
    }
  }

  return {photo: true, video};
}

/** 사진을 먼저 저장한 뒤 준비된 영상만 따로 앨범에 넣는다. */
export async function saveVideoToAlbum(videoUri: string): Promise<void> {
  if (!(await ensureWritePermission())) {
    throw new Error(getStrings().errors.noSavePermission);
  }
  await saveAsset(videoUri, 'video');
}

/**
 * iOS 가 사진 권한을 막아 둬서 실패했는지.
 *
 * iOS 는 권한 창을 처음 한 번만 띄운다. 그때 거절하면 그 뒤로는 묻지 않고
 * 바로 이 오류가 난다 — 앱이 다시 물어볼 방법은 없고 설정에서 켜야 한다.
 */
function isPermissionDenied(error: unknown): boolean {
  const code = (error as {code?: unknown} | null)?.code;
  return (
    code === 'E_PHOTO_LIBRARY_AUTH_DENIED' ||
    code === 'E_PHOTO_LIBRARY_AUTH_RESTRICTED'
  );
}

/**
 * 앨범에 넣는다. 권한 때문에 실패하면 noSavePermission 으로 바꿔 던진다 —
 * 화면이 그 문구를 보고 "설정 열기" 를 띄운다. 그대로 두면 "저장에
 * 실패했습니다" 만 떠서, 다시 눌러도 계속 실패하는 이유를 알 수 없었다.
 */
async function saveAsset(uri: string, type: 'photo' | 'video') {
  try {
    await CameraRoll.saveAsset(uri, {type, album: ALBUM_NAME});
  } catch (error) {
    if (isPermissionDenied(error)) {
      throw new Error(getStrings().errors.noSavePermission);
    }
    throw error;
  }
}
