package de.yfserver.apps

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import android.widget.Toast
import java.io.File
import java.util.concurrent.Executors

/**
 * Downloads an APK from the store, checks its SHA-256 against the verified index and installs it with
 * PackageInstaller. On Android 12+ updates of apps this store installed need no confirmation.
 */
object Installer {
    private val pool = Executors.newSingleThreadExecutor()
    /** Set by MainActivity: an install finished (or failed) for this package. */
    @Volatile var finished: ((String) -> Unit)? = null

    fun install(ctx: Context, pkg: String, progress: (Float?) -> Unit = {}) {
        val app = ctx.applicationContext
        progress(0f)
        pool.execute {
            try {
                val v = Repos.latest(app)[pkg] ?: throw IllegalStateException("$pkg is not in the store")
                val apk = File(app.cacheDir, "$pkg.apk")
                var last = -1
                Repos.download(app, v.url, apk) { done, total ->
                    val pct = if (total > 0) (done * 100 / total).toInt() else 0
                    if (pct != last) { last = pct; progress(pct / 100f) }
                }
                if (!Repos.sha256(apk).equals(v.sha256, ignoreCase = true)) {
                    apk.delete()
                    throw SecurityException("APK hash does not match the index")
                }
                val installer = app.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                    setAppPackageName(pkg)
                    if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                    if (Build.VERSION.SDK_INT >= 34) setRequestUpdateOwnership(true)
                }
                val id = installer.createSession(params)
                installer.openSession(id).use { session ->
                    apk.inputStream().use { input ->
                        session.openWrite("base.apk", 0, apk.length()).use { out ->
                            input.copyTo(out)
                            session.fsync(out)
                        }
                    }
                    val intent = Intent(app, InstallReceiver::class.java).putExtra("pkg", pkg)
                    // MUTABLE: PackageInstaller adds the status extras to this intent
                    val pending = PendingIntent.getBroadcast(app, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
                    session.commit(pending.intentSender)
                }
                apk.delete()
            } catch (e: Exception) {
                Log.w("Installer", "$pkg: $e")
                android.os.Handler(app.mainLooper).post { Toast.makeText(app, "Download fehlgeschlagen: ${e.message}", Toast.LENGTH_LONG).show() }
                progress(null)
                finished?.invoke(pkg)
            }
        }
    }
}

class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val pkg = intent.getStringExtra("pkg") ?: return
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                // First install, or an update of an app another installer put on the phone: Android asks once.
                val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                    else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_INTENT)
                confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let(ctx::startActivity)
            }
            else -> {
                if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) {
                    val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "Fehler $status"
                    Toast.makeText(ctx, "Installation fehlgeschlagen: $msg", Toast.LENGTH_LONG).show()
                }
                Installer.finished?.invoke(pkg)
            }
        }
    }
}
