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
            // Only updates Android installs without asking run in the background. The others would download the APK
            // and wait for a confirmation again every 30 minutes: they get one notification, the user updates them in the store.
            val (silent, ask) = if (Prefs.autoUpdate(ctx) && ctx.packageManager.canRequestPackageInstalls())
                updates.partition { Repos.silent(ctx, it.pkg) } else Pair(emptyList(), updates)
            // Only when something new is waiting, not again every 30 minutes for the same updates
            val key = ask.joinToString(",") { "${it.pkg}:${it.code}" }
            val prefs = ctx.getSharedPreferences("settings", Context.MODE_PRIVATE)
            if (ask.isNotEmpty() && key != prefs.getString("notified", null)) Notify.summary(ctx, ask.map { it.name })
            prefs.edit().putString("notified", key).apply()
            if (silent.isNotEmpty()) prefs.edit().remove("updated").apply() // Notify.updated: only this run's apps
            // Keep the job (and the process) alive until every APK is handed to Android
            // The store itself last: updating it ends this process and with it every install still queued.
            silent.sortedBy { it.pkg == ctx.packageName }.map { Installer.install(ctx, it.pkg, foreground = false) }.forEach { runCatching { it.get(20, TimeUnit.MINUTES) } }
        }
    }
}
