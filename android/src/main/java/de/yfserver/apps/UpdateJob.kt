package de.yfserver.apps

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Every 30 minutes (only on Wi-Fi unless switched off): fetch the repos and install all updates
 * (setting "Updates automatisch installieren"), each with a progress notification. Apps this store installed update
 * without asking (Android 12+); for the others Android asks once, through a notification. With the setting off,
 * one notification lists the available updates.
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
        fun schedule(ctx: Context) {
            val job = JobInfo.Builder(1, ComponentName(ctx, UpdateJob::class.java))
                .setPeriodic(30 * 60 * 1000L) // Android runs it within that window, saving battery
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
            if (Prefs.autoUpdate(ctx) && ctx.packageManager.canRequestPackageInstalls()) {
                // Keep the job (and the process) alive until every APK is handed to Android
                updates.map { Installer.install(ctx, it.pkg, foreground = false) }.forEach { runCatching { it.get(20, TimeUnit.MINUTES) } }
            } else {
                Notify.summary(ctx, updates.map { it.name })
            }
        }
    }
}
