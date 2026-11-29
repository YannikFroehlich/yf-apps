package de.yfserver.apps

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.app.Notification
import kotlin.concurrent.thread

/**
 * Every 6 hours (only on Wi-Fi unless switched off): fetch the repos, install updates of apps this store installed
 * without asking (Android 12+, setting "Updates automatisch installieren"), and notify about the rest.
 */
class UpdateJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        thread {
            try { run(applicationContext) } finally { jobFinished(params, false) }
        }
        return true
    }

    override fun onStopJob(params: JobParameters) = true

    companion object {
        private const val CHANNEL = "updates"

        fun schedule(ctx: Context) {
            val job = JobInfo.Builder(1, ComponentName(ctx, UpdateJob::class.java))
                .setPeriodic(6 * 60 * 60 * 1000L)
                .setRequiredNetworkType(if (Prefs.wifiOnly(ctx)) JobInfo.NETWORK_TYPE_UNMETERED else JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build()
            // A refused job must never keep the store from opening
            try { ctx.getSystemService(JobScheduler::class.java).schedule(job) } catch (e: Exception) { android.util.Log.w("UpdateJob", "schedule: $e") }
        }

        fun run(ctx: Context) {
            Repos.refresh(ctx)
            val updates = Repos.updates(ctx)
            if (updates.isEmpty()) return
            val silent = Prefs.autoUpdate(ctx) && Build.VERSION.SDK_INT >= 31 && ctx.packageManager.canRequestPackageInstalls()
            // Without asking only works for apps this store installed (it is their "installer of record").
            val (auto, manual) = updates.partition { silent && installedByUs(ctx, it.pkg) }
            auto.forEach { Installer.install(ctx, it.pkg) }
            if (manual.isNotEmpty()) notify(ctx, manual.map { it.name })
        }

        private fun installedByUs(ctx: Context, pkg: String) =
            Build.VERSION.SDK_INT >= 30 && try {
                ctx.packageManager.getInstallSourceInfo(pkg).installingPackageName == ctx.packageName
            } catch (e: Exception) { false }

        private fun notify(ctx: Context, names: List<String>) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Updates", NotificationManager.IMPORTANCE_DEFAULT))
            val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            val title = if (names.size == 1) "Update für ${names[0]}" else "${names.size} Updates verfügbar"
            nm.notify(1, Notification.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_launcher_foreground)
                .setContentTitle(title)
                .setContentText(names.joinToString(", "))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build())
        }
    }
}
