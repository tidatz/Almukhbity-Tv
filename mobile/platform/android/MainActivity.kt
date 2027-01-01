package tv.almukhbity.app

import android.graphics.Bitmap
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
                if (call.method != "frame") {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                val url = call.argument<String>("url")
                if (url == null || Uri.parse(url).scheme != "https" || Uri.parse(url).host == null) {
                    result.success(null)
                    return@setMethodCallHandler
                }
                covers.execute {
                    var data: ByteArray? = null
                    val retriever = MediaMetadataRetriever()
                    try {
                        retriever.setDataSource(url, emptyMap<String, String>())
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
                            scaled.compress(Bitmap.CompressFormat.JPEG, 72, output)
                            data = output.toByteArray()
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
