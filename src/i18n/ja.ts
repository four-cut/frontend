import type {Strings} from './ko';

/**
 * 일본어 문자열 — 초벌 번역이다.
 *
 * 일본에 실제로 낼 때는 원어민 검수를 한 번 거쳐야 한다. 특히 버튼 문구의
 * 경어체(です・ます)와 명사형(「保存」/「保存する」)이 화면마다 섞이지
 * 않았는지 보는 게 좋다.
 *
 * 브랜드명은 일본어 이름 「撮ってく？」(톳테쿠?)를 쓴다. 다만 사진 앱의 앨범
 * 이름은 한국어 "찍고갈래" 그대로다 — 앨범 이름으로 저장물을 찾기 때문에
 * 언어에 따라 바꾸면 갤러리가 갈라진다.
 */
const ja: Strings = {
  common: {
    wordmark: '撮ってく？',
    done: '完了',
    close: '閉じる',
    back: '戻る',
    home: 'ホームへ',
    next: '次へ',
    delete: '削除',
    apply: '適用',
    share: '共有する',
    cancel: 'キャンセル',
    retry: 'もう一度お試しください。',
  },

  tab: {
    shoot: 'カシャ',
    myFrames: 'マイフレーム',
    gallery: 'ギャラリー',
  },

  home: {
    shoot: '撮影する',
    fromAlbum: 'アルバムから選ぶ',
  },

  login: {
    consent: '14歳以上であり、利用規約とプライバシーポリシーに同意します',
    guide: 'ログインして始めましょう',
    connecting: '接続中…',
    kakao: 'カカオで始める',
    google: 'Googleで始める',
    apple: 'Appleで続ける',
    failed: 'ログインに失敗しました',
    appleIosOnly: 'AppleログインはiPhone・iPadのみご利用いただけます',
  },

  settings: {
    title: '設定',
    open: '設定を開く',
    language: '言語',
    /** 設定・アカウント */
    account: 'アカウント',
    signIn: 'ログイン',
    signOut: 'ログアウト',
    deleteAccount: '退会する',
    deleteTitle: '本当に退会しますか？',
    deleteBody:
      'アカウントとログイン情報、作成したフレームが削除され、元に戻せません。写真アプリに保存した4カット写真は削除されません。',
    deleteConfirm: '退会する',
    deleted: '退会が完了しました。',
    deleteFailed: '退会できませんでした。しばらくしてからもう一度お試しください。',
    /** 設定・情報 */
    info: '情報',
    privacy: 'プライバシーポリシー',
    terms: '利用規約',
  },

  guide: {
    title: 'ご案内',
    items: [
      'タイマーは6秒',
      '「撮影する」を押すとすぐに撮影',
      'QRで写真・動画を保存',
    ],
    cta: 'レイアウトを選ぶ',
  },

  layoutSelect: {
    portrait: '縦型',
    landscape: '横型',
    cardA11y: (label: string) => `${label}レイアウト`,
  },

  rotate: {
    title: '端末を回してください！',
    a11y: '端末を回してください。タップすると撮影に進みます',
  },

  capture: {
    needPermission: 'カメラの許可が必要です',
    noCamera: '使用できるカメラがありません',
    pickTitle: 'どちらのカメラで撮りますか？',
    front: 'イン',
    back: 'アウト',
    frontA11y: 'インカメラで撮影',
    backA11y: 'アウトカメラで撮影',
    shootNow: 'すぐに撮影',
    cameraFailed: 'カメラを起動できませんでした',
    pickAgain: 'カメラを選び直す',
  },

  albumPick: {
    title: 'アルバムから写真を選んでください',
    count: (picked: number, total: number) => `${picked}/${total}枚選択`,
    photoA11y: (order: number | null) =>
      order === null ? 'アルバムの写真' : `アルバムの写真、${order}番目に選択中`,
    preparing: '写真を準備中...',
    prepareFailed: '写真を読み込めませんでした。もう一度お試しください。',
  },

  photoSelect: {
    title: '写真を選んでください',
    count: (picked: number, total: number) => `写真を選択 (${picked}/${total})`,
    shotA11y: (index: number, order: number | null) =>
      order === null
        ? `撮影${index}枚目`
        : `撮影${index}枚目、${order}番目に選択中`,
  },

  /** 撮影の途中で抜けるときの確認 */
  leaveFlow: {
    title: '本当に戻りますか？',
    bodyShots: 'これまでに撮った写真は消え、最初の画面に戻ります。',
    bodyResult: '保存していない4カットは消え、最初の画面に戻ります。',
    stay: '続ける',
    leave: '戻る',
  },
  result: {
    myFrames: 'マイフレームを選ぶ',
    noFrames: '選べるフレームがありません',
    framesLoadFailed:
      'フレームを読み込めませんでした。もう一度お試しください。',
    applyFrameA11y: (name: string) => `${name}フレームを適用`,
    composeFailed: '合成に失敗しました',
    composeRetry: 'もう一度試す',
    zoomA11y: '完成した写真を拡大',

    save: {
      idle: '保存',
      saving: '保存中',
      saved: '保存済み',
      failed: '再保存',
    },
    saveFailed: '保存に失敗しました',
    savedTo: (album: string) => `写真アプリ > ${album} アルバムに保存しました`,
    videoPending: '動画はまだ準備中です',
    resaveHint: 'フレームを変えました。この写真も残すにはもう一度保存してください',
    videoLater: '動画は準備ができたら別に保存できます',
    saveVideo: '動画も保存する',
    savingVideo: '動画を保存中',
    videoSaved: '動画も一緒に保存しました',
    videoSaveFailed: '動画を保存できませんでした',
    shareTitle: '何を共有しますか？',
    sharePhoto: '写真',
    shareVideo: '動画',
    openSettings: '設定で許可する',
    permissionTitle: '写真へのアクセスを許可してください',
    permissionBody:
      '4カット写真を写真アプリに保存するには、写真へのアクセス許可が必要です。\n設定で許可してから、もう一度保存してください。',

    print: '印刷',
    printing: '印刷中',
    printJob: '撮ってく？ 4カット',

    qr: 'QR',
    qrPreparing: 'QR作成中',
    qrTitle: 'QRを読み取って受け取ってください',
    qrHint: 'スマホのカメラで読み取るとダウンロード画面が開きます',
    qrVideoOnly: '写真をアップロードできず、動画のみ受け取れます',
    qrPhotoOnly: '動画は準備中のため、今は写真のみ受け取れます',
    qrExpiry: (days: number) =>
      `${days}日間受け取れます。その後はリンクが無効になります`,
    qrImageFailed: 'QRを読み込めませんでした',
    qrImageRetry: '再読み込み',
    qrCancel: 'QR作成をキャンセル',
    qrVideoNotReady: '動画はまだ準備ができていません',
    qrNoFrame: 'サーバーに登録されたフレームがありません',
    qrFailed: 'QRを作成できませんでした',
    /** QR はサーバーが必要。つながらないときにできることを伝える。 */
    qrOffline:
      'QR を作るにはインターネット接続が必要です。今は保存か印刷をご利用ください。',
  },

  myFrames: {
    newFrame: '新規フレーム',
    addA11y: '新しいフレームを作る',
    zoomA11y: '拡大する',
    deleteA11y: 'このフレームを削除',
    loadFailed: 'フレームを読み込めませんでした',
    deleteTitle: 'このフレームを削除しますか？',
    deleteBody: (name: string) => `「${name}」を削除すると元に戻せません。`,
    deleteFailed: '削除できませんでした',
  },

  gallery: {
    signOut: 'ログアウト',
    needPermission: '写真へのアクセスを許可すると表示されます',
    empty: '保存した4カット写真はまだありません',
    emptyHint: '撮影して保存すると、ここに集まります',
    zoomA11y: '拡大する',
    deleteA11y: 'この4カットを削除',
    deleteTitle: 'この4カットを削除しますか？',
    deleteBody: '写真アプリの「最近削除した項目」に移動します。そこから元に戻せます。',
    deleteFailed: '削除できませんでした',
    monthTitle: (year: number, month: number) => `${year}年${month}月`,
  },

  albumPicker: {
    stickerTitle: 'アルバムからステッカーを選ぶ',
    backgroundTitle: 'アルバムから背景写真を選ぶ',
    needPermission:
      '写真へのアクセス許可がないため、アルバムを読み込めません。\n設定で許可してください。',
    loadFailed:
      'アルバムを読み込めませんでした。しばらくしてからもう一度お試しください。',
    empty: 'アルバムに写真がありません。',
  },

  frame: {
    title: 'フレームを作る',
    saving: '保存中...',
    saveFailed: '保存に失敗しました',
    nameTitle: 'フレーム名',
    nameDescription: 'マイフレームでこの名前で見分けられます',
    namePlaceholder: '例：クラスの4カット',
    save: '保存',

    text: 'テキスト',
    sticker: 'ステッカー',
    background: '背景',
    textColor: '文字色',
    sampleGlyph: 'あ',

    textPlaceholder: 'テキストを入力',
    deleteText: 'テキストを削除',
    deleteSticker: 'ステッカーを削除',
    editDone: '編集完了',
    textSmaller: '文字を小さく',
    textBigger: '文字を大きく',
    stickerSmaller: 'ステッカーを小さく',
    stickerBigger: 'ステッカーを大きく',
    rotateLabel: '回転',
    stickerRotateLeft: 'ステッカーを左に回す',
    stickerRotateRight: 'ステッカーを右に回す',
    stickerStraighten: 'まっすぐに',
    stickerGestureHint: '2本指で広げると大きさ、ひねると角度が変わります',

    pickColor: '色を選んでください',
    pickColorDirect: '色を直接指定',
    colorA11y: (hex: string) => `色 ${hex}`,
    textColorA11y: (hex: string) => `文字色 ${hex}`,
    badHex: '正しいカラーコードではありません（例: #FF8800）',

    bgFromPhoto: '写真で背景を作る',
    bgClearPhoto: '写真の背景を削除',
    bgAdjust: '写真の位置を調整',
    bgAdjustTitle: '背景写真',
    bgAdjustHint: 'ドラッグで移動、2本指で拡大・縮小できます',
    bgSmaller: '背景写真を小さく',
    bgBigger: '背景写真を大きく',
    bgFit: 'いっぱいに',
    bgFillLabel: '余白',
    bgFill: {
      edge: 'つなげる',
      average: '平均色',
      color: '背景色',
    },
    pickFromGallery: 'ギャラリーから選ぶ',
    pickFromGalleryHint: 'お気に入りの画像をステッカーにできます',
    defaultStickers: '基本ステッカー',

    weight: {
      400: '標準',
      500: '中太',
      600: '太字',
      700: '極太',
    },
    sizeLabel: 'サイズ',
    styleLabel: '文字',
    fontGanpan: 'カンパン体',
  },

  stickers: {
    logo: '撮ってく？ ロゴ',
    cat: 'ねこ',
    bear: 'くま',
    duo: 'くまとねこ',
    heart: 'ハート',
    brokenHeart: '割れたハート',
    star: '星',
    sparkle: 'きらきら',
    flower: '花',
    cherry: 'さくらんぼ',
    note: '音符',
    fire: '炎',
    paw: '肉球',
    crown: '王冠',
    skull: 'どくろ',
    bow: 'リボン',
    lightning: 'いなずま',
    speech: 'ふきだし',
    cool: 'COOL の文字',
    love: 'LOVE の文字',
    mood: 'MOOD の文字',
  },

  frameNames: {
    basicPortrait: 'ベーシック縦型',
    basicLandscape: 'ベーシック横型',
  },

  update: {
    requiredTitle: 'アップデートが必要です',
    requiredBody:
      'このバージョンは使えなくなりました。\n最新版にアップデートしてください。',
    optionalTitle: '新しいバージョンがあります',
    optionalBody:
      '最新版にアップデートすると、\nより快適にご利用いただけます。',
    update: 'アップデート',
    later: 'あとで',
  },

  errors: {
    noSaveTarget: '画像ファイルが作成されず、保存できません。',
    noSavePermission: '保存の許可がありません。',
    surfaceFailed: '描画領域を作成できませんでした。',
    photoUnreadable: (uri: string) =>
      `写真を読み込めませんでした: ${uri}（対応していない形式の可能性があります）`,
    frameNotFound: (frameId: string | number) =>
      `フレーム ${frameId} が見つかりません。`,
    requestFailed: (path: string, status: number, detail: string) =>
      `${path} のリクエストに失敗しました (${status} ${detail})`,
    /** ユーザーに表示する共通エラー文言 (api/userMessage.ts) */
    offline: 'インターネット接続が不安定です。接続を確認してからもう一度お試しください。',
    server: 'サーバーに問題が発生しました。しばらくしてからもう一度お試しください。',
  },
};

export default ja;
