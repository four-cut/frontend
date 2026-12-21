package com.fourcut.mediafile

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.Base64
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.fourcut.specs.NativeMediaFileSpec
import java.io.BufferedInputStream
import java.io.File
import java.io.InputStream

/**
 * Skia 로 합성한 이미지를 파일로 떨군다.
 *
 * 앨범 저장(CameraRoll)과 인쇄 API 가 모두 파일 경로를 받는데,
 * Skia 결과는 메모리 위의 바이트라 중간에 한 번 파일로 써야 한다.
 * 이것만 하자고 파일시스템 라이브러리를 통째로 들이는 건 과하다.
 */
class MediaFileModule(reactContext: ReactApplicationContext) :
    NativeMediaFileSpec(reactContext) {

  override fun getName(): String = NAME

  override fun writeBase64(base64: String, extension: String, promise: Promise) {
    try {
      // data URI 로 넘어와도 받아준다.
      val payload = base64.substringAfterLast("base64,")
      val bytes = Base64.decode(payload, Base64.DEFAULT)

      val file =
          File(reactApplicationContext.cacheDir, "strip_${System.currentTimeMillis()}.$extension")
      file.writeBytes(bytes)

      promise.resolve("file://" + file.absolutePath)
    } catch (error: Exception) {
      promise.reject(ERROR_CODE, error.message, error)
    }
  }

  override fun shareFile(fileUri: String, mimeType: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject(SHARE_ERROR_CODE, "화면이 없어 공유를 시작할 수 없습니다.")
      return
    }

    try {
      val file = File(fileUri.removePrefix("file://"))
      if (!file.exists()) {
        promise.reject(SHARE_ERROR_CODE, "공유할 파일을 찾을 수 없습니다.")
        return
      }

      // 캐시 파일을 그대로 넘기면 FileUriExposedException 이 난다.
      val shared =
          FileProvider.getUriForFile(
              reactApplicationContext,
              "${reactApplicationContext.packageName}.fileprovider",
              file,
          )

      val intent =
          Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, shared)
            // 받는 앱이 이 URI 를 읽을 수 있게 일회성 권한을 준다.
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }

      activity.startActivity(Intent.createChooser(intent, "공유하기"))
      // 시트를 띄우는 데까지가 우리 몫이다. 이후 취소는 오류가 아니다.
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject(SHARE_ERROR_CODE, error.message, error)
    }
  }

  override fun copyToCacheFile(uri: String, promise: Promise) {
    if (uri.startsWith("file://")) {
      promise.resolve(uri)
      return
    }
    try {
      // 릴리즈 빌드에서 번들 이미지(require)의 resolveAssetSource().uri는
      // URI가 아니라 안드로이드 drawable 리소스 이름뿐이다 (스킴이 없음).
      // Metro가 붙는 개발 모드의 http:// 와 달리 Skia가 못 읽으므로,
      // 리소스로 찾아 캐시 파일로 떠준다.
      val input =
          if (uri.contains("://")) {
            reactApplicationContext.contentResolver.openInputStream(Uri.parse(uri))
          } else {
            val resId =
                reactApplicationContext.resources.getIdentifier(
                    uri, "drawable", reactApplicationContext.packageName)
            if (resId == 0) null else reactApplicationContext.resources.openRawResource(resId)
          }
      if (input == null) {
        promise.reject(ERROR_CODE, "이미지를 열 수 없습니다.")
        return
      }

      // JPEG·PNG 는 그대로 복사한다 (다시 인코딩하면 화질만 떨어진다).
      // HEIC 면 null 로 빠져나와 JPEG 로 바꾼다.
      val copied =
          BufferedInputStream(input).use { stream ->
            stream.mark(HEADER_SIZE)
            val header = readHeader(stream)
            stream.reset()
            if (isHeifHeader(header)) {
              null
            } else {
              cacheFile("").also { file -> file.outputStream().use { stream.copyTo(it) } }
            }
          }
      val file = copied ?: convertHeifToJpeg(Uri.parse(uri))
      promise.resolve("file://" + file.absolutePath)
    } catch (error: UnsupportedImageException) {
      promise.reject(UNSUPPORTED_ERROR_CODE, error.message, error)
    } catch (error: Exception) {
      promise.reject(ERROR_CODE, error.message, error)
    }
  }

  private fun cacheFile(extension: String): File =
      File(reactApplicationContext.cacheDir, "picked_${System.currentTimeMillis()}$extension")

  /** 앞부분만 읽는다. read 는 한 번에 덜 채울 수 있어서 찰 때까지 돈다. */
  private fun readHeader(stream: InputStream): ByteArray {
    val header = ByteArray(HEADER_SIZE)
    var filled = 0
    while (filled < HEADER_SIZE) {
      val count = stream.read(header, filled, HEADER_SIZE - filled)
      if (count < 0) {
        break
      }
      filled += count
    }
    return header.copyOf(filled)
  }

  /**
   * HEIC/HEIF(·AVIF)인지 파일 앞부분으로 본다. "....ftyp" 뒤에 브랜드가 온다.
   *
   * 확장자나 MediaStore 의 MIME 은 믿지 않는다. 메신저·클라우드로 받은
   * 사진은 이름이 .jpg 인데 속은 HEIC 인 경우가 있다.
   */
  private fun isHeifHeader(header: ByteArray): Boolean {
    if (header.size < HEADER_SIZE) {
      return false
    }
    val box = String(header, 4, 4, Charsets.US_ASCII)
    val brand = String(header, 8, 4, Charsets.US_ASCII)
    return box == "ftyp" && brand in HEIF_BRANDS
  }

  /**
   * HEIC 를 JPEG 로 바꿔 캐시에 쓴다. Skia 가 HEIC 를 디코딩하지 못해서,
   * 그대로 넘기면 합성이 "합성에 실패했습니다"로 끝난다. (iOS 도 같은 이유로
   * copyToCacheFile 에서 JPEG 로 바꾼다.)
   *
   * - 시스템 디코더(ImageDecoder)로 읽는다. 안드로이드 9 부터 있다. 그
   *   아래는 HEIC 를 읽을 길이 없어서 실패로 돌려보낸다 — 앨범 화면이
   *   "사진을 불러오지 못했어요"를 띄운다.
   * - ImageDecoder 가 회전 정보를 픽셀에 반영해 주므로, 세로 사진이
   *   눕지 않는다. JPEG 에 회전 정보를 따로 적을 필요가 없다.
   * - 아주 큰 사진(2억 화소 모드 등)을 원본 그대로 풀면 수백 MB 라
   *   메모리가 모자란다. 긴 변을 MAX_DECODE_SIDE 로 줄여서 푼다. 합성
   *   결과(폭 2400px)에 쓰기에는 충분하다.
   */
  private fun convertHeifToJpeg(uri: Uri): File {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
      throw UnsupportedImageException("이 기기에서는 HEIC 사진을 읽을 수 없습니다.")
    }
    val source = ImageDecoder.createSource(reactApplicationContext.contentResolver, uri)
    val bitmap =
        try {
          ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
            // 하드웨어 비트맵은 JPEG 로 다시 쓸 수 없는 기기가 있다.
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val width = info.size.width
            val height = info.size.height
            val longSide = maxOf(width, height)
            if (longSide > MAX_DECODE_SIDE) {
              val scale = MAX_DECODE_SIDE.toDouble() / longSide
              decoder.setTargetSize(
                  maxOf(1, (width * scale).toInt()), maxOf(1, (height * scale).toInt()))
            }
          }
        } catch (error: Exception) {
          throw UnsupportedImageException("HEIC 사진을 변환하지 못했습니다.", error)
        }

    val file = cacheFile(".jpg")
    try {
      file.outputStream().use { out ->
        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)) {
          throw UnsupportedImageException("HEIC 사진을 변환하지 못했습니다.")
        }
      }
    } catch (error: Exception) {
      file.delete()
      throw error
    } finally {
      bitmap.recycle()
    }
    return file
  }

  private class UnsupportedImageException(message: String, cause: Throwable? = null) :
      Exception(message, cause)


  override fun deleteFiles(uris: ReadableArray, promise: Promise) {
    // 앱 캐시 폴더 밖은 절대 지우지 않는다. copyToCacheFile 은 이미 file:// 인
    // 입력을 복사 없이 그대로 돌려주는데, 그런 경로가 세션에 섞이면 사용자의
    // 원본 사진을 지우게 된다. 이 함수가 지울 수 있는 건 앱이 만든 임시 파일뿐이다.
    val cacheRoot = reactApplicationContext.cacheDir.canonicalPath + File.separator
    var removed = 0
    for (index in 0 until uris.size()) {
      val raw = uris.getString(index) ?: continue
      try {
        val path = (if (raw.startsWith("file://")) Uri.parse(raw).path else raw) ?: continue
        val file = File(path)
        if (!file.canonicalPath.startsWith(cacheRoot)) {
          continue
        }
        if (file.delete()) {
          removed++
        }
      } catch (error: Exception) {
        // 한 장이 안 지워졌다고 나머지까지 포기할 이유는 없다.
      }
    }
    promise.resolve(removed)
  }

  override fun getDocumentDirectory(promise: Promise) {
    promise.resolve("file://" + reactApplicationContext.filesDir.absolutePath)
  }

  override fun copyFile(fromUri: String, toPath: String, promise: Promise) {
    try {
      val source = toFile(fromUri)
      if (!source.exists()) {
        promise.reject(ERROR_CODE, "복사할 파일을 찾을 수 없습니다: $fromUri")
        return
      }
      val target = toFile(toPath)
      target.parentFile?.mkdirs()
      source.copyTo(target, overwrite = true)
      promise.resolve("file://" + target.absolutePath)
    } catch (error: Exception) {
      promise.reject(ERROR_CODE, error.message, error)
    }
  }

  override fun writeTextFile(path: String, content: String, promise: Promise) {
    try {
      val target = toFile(path)
      target.parentFile?.mkdirs()
      // 쓰는 도중 앱이 꺼져도 반쯤 쓴 파일이 남지 않게 임시 파일에 쓰고 바꿔 끼운다.
      val temp = File(target.path + ".tmp")
      temp.writeText(content, Charsets.UTF_8)
      if (!temp.renameTo(target)) {
        temp.copyTo(target, overwrite = true)
        temp.delete()
      }
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject(ERROR_CODE, error.message, error)
    }
  }

  override fun readTextFile(path: String, promise: Promise) {
    try {
      promise.resolve(toFile(path).readText(Charsets.UTF_8))
    } catch (error: Exception) {
      promise.reject(READ_ERROR_CODE, error.message, error)
    }
  }

  override fun listDirectory(path: String, promise: Promise) {
    val names = Arguments.createArray()
    toFile(path).list()?.sorted()?.forEach { names.pushString(it) }
    promise.resolve(names)
  }

  override fun deleteDirectory(path: String, promise: Promise) {
    try {
      val target = toFile(path)
      // filesDir 바로 아래부터만 지운다. filesDir 자체나 그 밖은 거절한다.
      val filesRoot = reactApplicationContext.filesDir.canonicalPath + File.separator
      if (!target.canonicalPath.startsWith(filesRoot)) {
        promise.reject(DELETE_ERROR_CODE, "앱 저장 폴더 밖은 지울 수 없습니다: $path")
        return
      }
      if (!target.exists()) {
        promise.resolve(null)
        return
      }
      // 파일을 하나씩 지우다 중간에 실패하면 반쯤 지워진 폴더가 남는다. 먼저
      // 점(.)으로 시작하는 이름으로 통째로 옮겨서 한 번에 "없는 것"으로 만든
      // 뒤 지운다. 옮긴 뒤 지우다 실패한 찌꺼기는 목록에서 보이지 않는다.
      val trash = File(target.parentFile, ".trash-${target.name}-${System.currentTimeMillis()}")
      val victim = if (target.renameTo(trash)) trash else target
      if (!victim.deleteRecursively() && victim == target) {
        promise.reject(DELETE_ERROR_CODE, "폴더를 다 지우지 못했습니다: $path")
        return
      }
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject(DELETE_ERROR_CODE, error.message, error)
    }
  }

  private fun toFile(pathOrUri: String): File =
      File(if (pathOrUri.startsWith("file://")) Uri.parse(pathOrUri).path ?: "" else pathOrUri)

  companion object {
    const val NAME = "MediaFile"
    private const val ERROR_CODE = "MEDIA_FILE_WRITE_FAILED"
    private const val SHARE_ERROR_CODE = "MEDIA_FILE_SHARE_FAILED"
    private const val READ_ERROR_CODE = "MEDIA_FILE_READ_FAILED"
    private const val DELETE_ERROR_CODE = "MEDIA_FILE_DELETE_FAILED"
    private const val UNSUPPORTED_ERROR_CODE = "MEDIA_FILE_UNSUPPORTED_IMAGE"

    /** "....ftyp" + 브랜드 4바이트. */
    private const val HEADER_SIZE = 12
    private val HEIF_BRANDS =
        setOf("heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1", "avif", "avis")

    /** HEIC 를 풀 때 긴 변의 최대 픽셀. */
    private const val MAX_DECODE_SIDE = 4096

    /** iOS 의 UIImageJPEGRepresentation(0.95) 와 맞춘다. */
    private const val JPEG_QUALITY = 95
  }
}
