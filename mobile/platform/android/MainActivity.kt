package tv.almukhbity.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
    private val covers = Executors.newFixedThreadPool(2)
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "tv.almukhbity/covers")
            .setMethodCallHandler { call, result ->
                if (call.method == "localImage") {
                    val path = call.argument<String>("path")
                    if (path == null || !java.io.File(path).isFile) {
                        result.success(null)
                        return@setMethodCallHandler
                    }
                    covers.execute {
                        var data: ByteArray? = null
                        try {
                            val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                            BitmapFactory.decodeFile(path, options)
                            if (options.outWidth > 0 && options.outHeight > 0) {
                                var sample = 1
                                while (maxOf(options.outWidth, options.outHeight) / sample > 768) sample *= 2
                                options.inJustDecodeBounds = false
                                options.inSampleSize = sample
                                val bitmap = BitmapFactory.decodeFile(path, options)
                                if (bitmap != null) {
                                    val ratio = minOf(1f, 384f / maxOf(bitmap.width, bitmap.height))
                                    val scaled = Bitmap.createScaledBitmap(bitmap, maxOf(1,(bitmap.width*ratio).toInt()), maxOf(1,(bitmap.height*ratio).toInt()), true)
                                    val output = ByteArrayOutputStream()
                                    val format = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
                                    for (quality in listOf(82, 65, 45, 30)) {
                                        output.reset()
                                        if (scaled.compress(format, quality, output) && output.size() in 1..131072) {
                                            data = output.toByteArray()
                                            break
                                        }
                                    }
                                    if (scaled !== bitmap) scaled.recycle()
                                    bitmap.recycle()
                                }
                            }
                        } catch (_: Exception) {}
                        runOnUiThread { result.success(data) }
                    }
                    return@setMethodCallHandler
                }
                val localPoster = call.method == "localPoster"
                if (call.method != "frame" && !localPoster) {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                val url = call.argument<String>(if (localPoster) "path" else "url")
                if (url == null || (localPoster && !java.io.File(url).isFile) || (!localPoster && (Uri.parse(url).scheme != "https" || Uri.parse(url).host == null))) {
                    result.success(null)
                    return@setMethodCallHandler
                }
                covers.execute {
                    var data: ByteArray? = null
                    val retriever = MediaMetadataRetriever()
                    try {
                        if (localPoster) retriever.setDataSource(url) else retriever.setDataSource(url, emptyMap<String, String>())
                        val bitmap = if (Build.VERSION.SDK_INT >= 27) {
                            val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 260
                            val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 440
                            val ratio = minOf(260f / maxOf(width, 1), 440f / maxOf(height, 1), 1f)
                            retriever.getScaledFrameAtTime(150_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                                maxOf(1, (width * ratio).toInt()), maxOf(1, (height * ratio).toInt()))
                        } else retriever.getFrameAtTime(150_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                        if (bitmap != null && bitmap.width > 0 && bitmap.height > 0) {
                            val ratio = minOf(260f / bitmap.width, 440f / bitmap.height, 1f)
                            val scaled = Bitmap.createScaledBitmap(
                                bitmap,
                                maxOf(1, (bitmap.width * ratio).toInt()),
                                maxOf(1, (bitmap.height * ratio).toInt()),
                                true
                            )
                            val output = ByteArrayOutputStream()
                            if (localPoster) {
                                val format = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
                                for (quality in listOf(80, 65, 45, 30)) {
                                    output.reset()
                                    if (scaled.compress(format, quality, output) && output.size() in 1..98304) {
                                        data = output.toByteArray()
                                        break
                                    }
                                }
                            } else {
                                scaled.compress(Bitmap.CompressFormat.JPEG, 72, output)
                                data = output.toByteArray()
                            }
                            if (scaled !== bitmap) scaled.recycle()
                            bitmap.recycle()
                        }
                    } catch (_: Exception) {
                        // Unsupported video or a network error: keep the profile's fallback tile.
                    } finally {
                        try { retriever.release() } catch (_: Exception) {}
                    }
                    runOnUiThread { result.success(data) }
                }
            }
    }
    override fun onDestroy() {
        covers.shutdownNow()
        super.onDestroy()
    }
}
