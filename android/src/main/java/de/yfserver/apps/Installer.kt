package de.yfserver.apps

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.Future

/**
 * Downloads an APK from the store, checks its SHA-256 against the verified index and installs it with
 * PackageInstaller. On Android 12+ updates of apps this store installed need no confirmation.
 * Every install shows a notification with its progress and result.
 */
object Installer {
    private val pool = Executors.newSingleThreadExecutor()
    /** Set by MainActivity: an install finished (or failed) for this package. */
    @Volatile var finished: ((String) -> Unit)? = null
    /** Set by MainActivity: Android waits for the user to confirm the install of this package. */
    @Volatile var waiting: ((String) -> Unit)? = null
    /** Set by MainActivity: download/install progress of any install (also automatic ones), null = done. */
    @Volatile var progress: ((String, Float?) -> Unit)? = null
    /** Set by MainActivity: an install the user started failed (app name, message); shown as a dialog. */
    @Volatile var failed: ((String, String) -> Unit)? = null
    /** Packages queued or downloading: a second tap (or the update job) must not start a second install and dialog. */
    private val active = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    /** Last progress of each active install, so the store can show installs it did not start (UpdateJob). */
    private val state = java.util.concurrent.ConcurrentHashMap<String, Float>()
    /** Installs the user tapped, also when an automatic one for the same app was already running. */
    private val tapped = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    /** Android's confirm screen per package while it waits: tapping the app again reopens it (cancelled or hidden). */
    val confirms = java.util.concurrent.ConcurrentHashMap<String, Intent>()

    fun running(): Map<String, Float> = HashMap(state)

    private fun report(pkg: String, f: Float?) {
        if (f == null) state.remove(pkg) else state[pkg] = f
        progress?.invoke(pkg, f)
    }
    /** Automatic updates wait at most this long for the app to leave the screen; below the UpdateJob interval. */
    private const val WAIT_MS = 25 * 60 * 1000L
    /** Open sessions of this store from which on all are dropped before a new install (Android's limit: 50). */
    private const val MAX_OPEN_SESSIONS = 20

    /**
     * Returns when the APK is handed to Android; the result arrives in InstallReceiver.
     * code: a specific (older) version, null = the newest. Android cannot downgrade in place: MainActivity
     * uninstalls a newer installed version first.
     */
    fun install(ctx: Context, pkg: String, code: Long? = null, foreground: Boolean = true): Future<*> {
        val app = ctx.applicationContext
        if (foreground) tapped.add(pkg)
        if (!active.add(pkg)) {
            // Already running (often an automatic update): show its progress instead of silently doing nothing;
            // [tapped] makes it ask in the foreground when Android wants a confirmation.
            report(pkg, state[pkg] ?: 0f)
            return java.util.concurrent.CompletableFuture.completedFuture(Unit)
        }
        report(pkg, 0f)
        return pool.submit {
            var name = pkg
            var code0 = -1L
            var id = -1
            val installer = app.packageManager.packageInstaller
            try {
                val v = (if (code == null) Repos.latest(app)[pkg] else Repos.version(app, pkg, code))
                    ?: throw IllegalStateException("$pkg ${code ?: ""} is not in the store")
                name = v.name
                code0 = v.code
                if (Repos.otherSigner(app.packageManager, v))
                    throw IllegalStateException("Installierte Version hat einen anderen Signaturschlüssel. Einmal deinstallieren, dann aus dem Store installieren.")
                // The APK stays until the install succeeds: a cancelled confirmation or a failed install does not
                // download it again, and a broken-off download continues where it stopped (.part).
                val dir = File(app.cacheDir, "apks").apply { mkdirs() }
                val apk = File(dir, "$pkg-${v.code}.apk")
                val part = File(dir, "$pkg-${v.code}.part")
                dir.listFiles { f -> f.name.startsWith("$pkg-") && f != apk && f != part }?.forEach { it.delete() } // older versions
                if (apk.exists() && Repos.sha256(apk).equals(v.sha256, ignoreCase = true)) report(pkg, 1f)
                else {
                    apk.delete()
                    Notify.progress(app, pkg, name, 0)
                    var last = -1
                    Repos.download(app, v.url, part, resume = true) { done, total ->
                        val pct = if (total > 0) (done * 100 / total).toInt() else 0
                        if (pct != last) {
                            last = pct
                            report(pkg, pct / 100f)
                            if (pct % 2 == 0) Notify.progress(app, pkg, name, pct)
                        }
                    }
                    if (!Repos.sha256(part).equals(v.sha256, ignoreCase = true)) {
                        part.delete()
                        throw SecurityException("Prüfsumme der APK stimmt nicht mit dem Store überein")
                    }
                    if (!part.renameTo(apk)) throw java.io.IOException("APK nicht speicherbar")
                }
                report(pkg, 1f)
                Notify.progress(app, pkg, name, null) // installing
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                    setAppPackageName(pkg)
                    if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                    if (Build.VERSION.SDK_INT >= 34) setRequestUpdateOwnership(true)
                }
                // Sessions that never finish (an automatic update waiting for a confirmation nobody gives, or for the app
                // to leave the screen) stay open, and Android allows only 50 per installer: then every install fails with
                // "Too many active sessions". A new install of an app replaces its old session; with many open, all go.
                val mine = installer.mySessions
                for (s in mine) if (s.appPackageName == pkg || mine.size >= MAX_OPEN_SESSIONS) runCatching { installer.abandonSession(s.sessionId) }
                id = installer.createSession(params)
                installer.openSession(id).use { session ->
                    apk.inputStream().use { input ->
                        session.openWrite("base.apk", 0, apk.length()).use { out ->
                            input.copyTo(out)
                            session.fsync(out)
                        }
                    }
                    val fg = pkg in tapped
                    val intent = Intent(app, InstallReceiver::class.java).putExtra("pkg", pkg).putExtra("name", name).putExtra("fg", fg).putExtra("code", v.code)
                        .putExtra("update", Repos.installedCode(app.packageManager, pkg) != null)
                    // MUTABLE: PackageInstaller adds the status extras to this intent
                    val pending = PendingIntent.getBroadcast(app, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
                    if (!fg && Build.VERSION.SDK_INT >= 34) {
                        // Automatic update: Android installs it only while the app is not on screen, so an update
                        // never closes an app mid-use. Not done within WAIT_MS: STATUS_FAILURE_TIMEOUT, the next
                        // UpdateJob run (30 min) tries again.
                        installer.commitSessionAfterInstallConstraintsAreMet(id, pending.intentSender,
                            PackageInstaller.InstallConstraints.Builder().setAppNotTopVisibleRequired().build(), WAIT_MS)
                        Notify.cancel(app, pkg) // no "Gleich fertig" for minutes while it waits
                    } else session.commit(pending.intentSender)
                    id = -1
                }
            } catch (e: Exception) {
                Log.w("Installer", "$pkg: $e")
                if (id >= 0) runCatching { installer.abandonSession(id) } // else it stays open until the next reboot
                Notify.result(app, pkg, "$name: Update fehlgeschlagen", e.message ?: e.toString())
                // Notifications may be off: an install the user tapped also says so on screen
                History.add(app, pkg, code0, ok = false, auto = pkg !in tapped, msg = e.message ?: e.toString())
                if (pkg in tapped) failed?.invoke(name,
                    if (e is java.io.IOException) "Keine Verbindung zum Store. Internet prüfen und nochmal tippen.\n\n${e.message}" else e.message ?: e.toString())
                report(pkg, null)
                finished?.invoke(pkg)
            } finally {
                active.remove(pkg)
                tapped.remove(pkg)
                state.remove(pkg)
            }
        }
    }
}

class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val pkg = intent.getStringExtra("pkg") ?: return
        val name = intent.getStringExtra("name") ?: pkg
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                // First install, or an update of an app another installer put on the phone: Android asks once.
                val confirm = (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                    else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_INTENT))?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) ?: return
                // Tapped in the store: show the dialog now. Automatic updates only notify, so the dialog
                // does not pop up by itself every 30 minutes.
                // The notification stays as a fallback in case Android blocks the dialog.
                Installer.confirms[pkg] = confirm
                Installer.waiting?.invoke(pkg)
                Notify.result(ctx, pkg, "$name: Bestätigung nötig", "Tippen, um die Installation zu bestätigen",
                    PendingIntent.getActivity(ctx, pkg.hashCode(), confirm, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
                if (intent.getBooleanExtra("fg", true)) try { ctx.startActivity(confirm) } catch (e: Exception) { }
            }
            PackageInstaller.STATUS_SUCCESS -> {
                Installer.confirms.remove(pkg)
                File(ctx.cacheDir, "apks").listFiles { f -> f.name.startsWith("$pkg-") }?.forEach { it.delete() }
                History.add(ctx, pkg, intent.getLongExtra("code", -1), ok = true, auto = !intent.getBooleanExtra("fg", true))
                if (!intent.getBooleanExtra("fg", true)) {
                    // Automatic update: one notification for all apps of this run instead of one per app
                    Notify.cancel(ctx, pkg)
                    Notify.updated(ctx, name)
                } else {
                    val open = ctx.packageManager.getLaunchIntentForPackage(pkg)?.let {
                        PendingIntent.getActivity(ctx, pkg.hashCode(), it, PendingIntent.FLAG_IMMUTABLE)
                    }
                    val title = if (intent.getBooleanExtra("update", true)) "$name aktualisiert" else "$name installiert"
                    Notify.result(ctx, pkg, title, "Version aus YFAppstore installiert", open)
                }
                Installer.finished?.invoke(pkg)
            }
            else -> {
                Installer.confirms.remove(pkg)
                if (status != PackageInstaller.STATUS_FAILURE_TIMEOUT) History.add(ctx, pkg, intent.getLongExtra("code", -1), ok = false,
                    auto = !intent.getBooleanExtra("fg", true),
                    msg = if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "Abgebrochen" else intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "Fehler $status")
                // TIMEOUT: an automatic update waited for the app to leave the screen; the next run tries again
                if (status == PackageInstaller.STATUS_FAILURE_ABORTED || status == PackageInstaller.STATUS_FAILURE_TIMEOUT) Notify.cancel(ctx, pkg)
                else Notify.result(ctx, pkg, "$name: Update fehlgeschlagen",
                    intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "Fehler $status")
                Installer.finished?.invoke(pkg)
            }
        }
    }
}

/** The last installs and failures (files/history.json), newest last, for the store's settings panel. */
object History {
    private const val MAX = 30

    @Synchronized fun add(ctx: Context, pkg: String, code: Long, ok: Boolean, auto: Boolean, msg: String? = null) {
        val f = File(ctx.filesDir, "history.json")
        val old = runCatching { org.json.JSONArray(f.readText()) }.getOrDefault(org.json.JSONArray())
        val next = org.json.JSONArray()
        for (i in maxOf(0, old.length() - MAX + 1) until old.length()) next.put(old.get(i))
        next.put(org.json.JSONObject().put("t", System.currentTimeMillis()).put("pkg", pkg).put("code", code)
            .put("ok", ok).put("auto", auto).put("msg", msg ?: ""))
        runCatching { f.writeText(next.toString()) }
    }

    @Synchronized fun json(ctx: Context): String = runCatching { File(ctx.filesDir, "history.json").readText() }.getOrDefault("[]")
}

/** One notification per app: progress while downloading and installing, then the result. */
object Notify {
    private const val PROGRESS = "installs"
    const val UPDATES = "updates"

    private fun nm(ctx: Context): NotificationManager {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannels(listOf(
            NotificationChannel(PROGRESS, "Installationen", NotificationManager.IMPORTANCE_LOW),
            NotificationChannel(UPDATES, "Updates und Ergebnisse", NotificationManager.IMPORTANCE_DEFAULT),
        ))
        return nm
    }

    private fun openStore(ctx: Context) =
        PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

    /** percent null = installing (indeterminate bar). */
    fun progress(ctx: Context, pkg: String, name: String, percent: Int?) {
        nm(ctx).notify(pkg.hashCode(), Notification.Builder(ctx, PROGRESS)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle(if (percent == null) "$name wird installiert" else "$name wird geladen")
            .setContentText(if (percent == null) "Gleich fertig …" else "$percent %")
            .setProgress(100, percent ?: 0, percent == null)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openStore(ctx))
            .build())
    }

    fun result(ctx: Context, pkg: String, title: String, text: String, tap: PendingIntent? = null) {
        nm(ctx).notify(pkg.hashCode(), Notification.Builder(ctx, UPDATES)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(tap ?: openStore(ctx))
            .build())
    }

    fun summary(ctx: Context, names: List<String>) {
        val title = if (names.size == 1) "Update für ${names[0]}" else "${names.size} Updates verfügbar"
        nm(ctx).notify(1, Notification.Builder(ctx, UPDATES)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle(title)
            .setContentText(names.joinToString(", "))
            .setAutoCancel(true)
            .setContentIntent(openStore(ctx))
            .build())
    }

    /** Automatic updates: names collect per UpdateJob run (it clears "updated"), shown as one notification. */
    fun updated(ctx: Context, name: String) {
        val prefs = ctx.getSharedPreferences("settings", Context.MODE_PRIVATE)
        val names = (prefs.getString("updated", "")!!.split("\n").filter { it.isNotEmpty() } + name).distinct()
        prefs.edit().putString("updated", names.joinToString("\n")).apply()
        nm(ctx).notify(2, Notification.Builder(ctx, UPDATES)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle(if (names.size == 1) "${names[0]} aktualisiert" else "${names.size} Apps aktualisiert")
            .setContentText(if (names.size == 1) "Automatisch aus YFAppstore aktualisiert" else names.joinToString(", "))
            .setAutoCancel(true)
            .setContentIntent(openStore(ctx))
            .build())
    }

    fun cancel(ctx: Context, pkg: String) = nm(ctx).cancel(pkg.hashCode())
}
