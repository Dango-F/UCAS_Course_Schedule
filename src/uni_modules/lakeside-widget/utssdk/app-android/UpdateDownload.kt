package com.lakeside.widget

import android.app.DownloadManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import androidx.annotation.Keep
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection

@Keep
object UpdateDownload {
    private const val MIME = "application/vnd.android.package-archive"
    private val worker = Executors.newSingleThreadExecutor()
    private val allowed = Regex("""https://(gitee\.com/yukidangofan/ucas-course-schedule|github\.com/Dango-F/UCAS_Course_Schedule)/releases/download/v?\d+\.\d+\.\d+/[A-Za-z0-9_-][A-Za-z0-9._-]*\.apk""")

    @JvmStatic
    fun fetch(context: Context, url: String, size: Int, sha256: String, complete: (String) -> Unit) {
        worker.execute {
            val result = try {
                require(allowed.matches(url) && size in 1..268435456 && sha256.matches(Regex("[a-f0-9]{64}")))
                val tmp = File(context.cacheDir, "course-update.part")
                try {
                    transfer(URL(url), tmp, size, sha256)
                    try {
                        save(context, tmp, url.substringAfterLast('/'))
                        "ok"
                    } catch (_: Exception) { "storage" }
                } finally { tmp.delete() }
            } catch (_: Exception) { "failed" }
            Handler(Looper.getMainLooper()).post { complete(result) }
        }
    }

    private fun transfer(start: URL, file: File, size: Int, hash: String) {
        var url = start
        val deadline = SystemClock.elapsedRealtime() + 180000
        repeat(6) {
            require(url.protocol == "https")
            val conn = url.openConnection() as HttpsURLConnection
            try {
                conn.instanceFollowRedirects = false
                conn.connectTimeout = 10000
                conn.readTimeout = 15000
                conn.setRequestProperty("Accept-Encoding", "identity")
                val status = conn.responseCode
                if (status in listOf(301, 302, 303, 307, 308)) {
                    url = URL(url, requireNotNull(conn.getHeaderField("Location")))
                    return@repeat
                }
                require(status == HttpURLConnection.HTTP_OK)
                require(conn.contentLength == -1 || conn.contentLength == size)
                val digest = MessageDigest.getInstance("SHA-256")
                var total = 0
                conn.inputStream.use { input ->
                    file.outputStream().use { output ->
                        val bytes = ByteArray(65536)
                        while (true) {
                            val n = input.read(bytes)
                            if (n < 0) break
                            total += n
                            require(total <= size && SystemClock.elapsedRealtime() < deadline)
                            digest.update(bytes, 0, n)
                            output.write(bytes, 0, n)
                        }
                    }
                }
                require(total == size && digest.digest().joinToString("") { "%02x".format(it) } == hash)
                return
            } finally { conn.disconnect() }
        }
        error("Too many redirects")
    }

    @Suppress("DEPRECATION")
    private fun save(context: Context, file: File, name: String) {
        if (Build.VERSION.SDK_INT >= 29) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, MIME)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values))
            try {
                requireNotNull(resolver.openOutputStream(uri)).use { out -> file.inputStream().use { it.copyTo(out) } }
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                check(resolver.update(uri, values, null, null) == 1)
            } catch (e: Exception) {
                resolver.delete(uri, null, null)
                throw e
            }
        } else {
            val dir = requireNotNull(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS))
            val out = File(dir, name)
            file.copyTo(out, overwrite = true)
            val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            check(manager.addCompletedDownload(name, "湖畔课表", false, MIME, out.absolutePath, out.length(), true) >= 0)
        }
    }

    @JvmStatic
    fun openDownloads(context: Context): Boolean = try {
        context.startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (_: Exception) { false }
}
