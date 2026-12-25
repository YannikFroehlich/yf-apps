package de.yfserver.apps

import android.content.Context
import android.content.pm.PackageManager
import android.util.Base64
import android.util.Log
import android.webkit.WebResourceResponse
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.jar.JarFile

/** German on German phones, English on all others, like web/i18n.js. */
fun tr(de: String, en: String) = if (java.util.Locale.getDefault().language == "de") de else en

/**
 * The two F-Droid repos on repo.yfserver.de. An index is only accepted when entry.jar is signed with the pinned repo
 * key, index-v2.json matches the hash in entry.json and the timestamp is not older than the last accepted one
 * (no rollback to an index with old, vulnerable versions). The verified index is cached, so the UI works offline.
 */
object Repos {
    /** SHA-256 of the repo signing certificate (yf-apps README). A different key means a forged repo. */
    const val FINGERPRINT = "0185EEC3AEB9C166BFF3AC52B9FE6FB4284D4F3205F811072D06FF3A0F960E1B"
    const val PUBLIC_BASE = "https://repo.yfserver.de/repo"
    const val PRIVATE_BASE = "https://repo.yfserver.de/private/repo"
    private const val TAG = "Repos"
    private val NOTES = listOf("changelogs.json", "changelogs-en.json") // German, English
    private const val UA = "yfserver-apps (Android)"

    class Repo(val id: String, val base: String) {
        val private get() = base == PRIVATE_BASE
    }
    val all = listOf(Repo("public", PUBLIC_BASE), Repo("private", PRIVATE_BASE))

    class AuthException : IOException("401")
    class Version(val pkg: String, val code: Long, val url: String, val sha256: String, val name: String, val signer: String? = null)

    /** Shown in the UI below the login form; null = no problem. */
    @Volatile var loginError: String? = null
    private val lock = Any()

    fun refresh(ctx: Context) = synchronized(lock) {
        for (repo in all) {
            if (repo.private && Account.credentials(ctx) == null) continue
            try {
                update(ctx, repo)
                if (repo.private) loginError = null
            } catch (e: AuthException) {
                loginError = tr("Benutzername oder Passwort stimmt nicht.", "User name or password is wrong.")
            } catch (e: Exception) {
                Log.w(TAG, "${repo.id}: ${e.message}")
            }
        }
    }

    private fun update(ctx: Context, repo: Repo) {
        val jar = File(ctx.cacheDir, "${repo.id}-entry.jar")
        download(ctx, "${repo.base}/entry.jar", jar)
        val entry = JarFile(jar, true).use { jf ->
            val je = jf.getJarEntry("entry.json") ?: throw IOException("entry.json missing")
            // The signers are only known after the entry was read completely; a wrong digest throws here.
            val text = jf.getInputStream(je).use { it.readBytes() }.toString(Charsets.UTF_8)
            val certs = je.certificates ?: throw SecurityException("entry.jar is not signed")
            if (certs.size != 1 || !sha256(certs[0].encoded).equals(FINGERPRINT, ignoreCase = true)) {
                throw SecurityException("entry.jar is signed with an unknown key")
            }
            JSONObject(text)
        }
        jar.delete()
        val prefs = ctx.getSharedPreferences("repos", Context.MODE_PRIVATE)
        val timestamp = entry.getLong("timestamp")
        if (timestamp < prefs.getLong("${repo.id}.timestamp", 0)) throw SecurityException("index older than the cached one")
        val index = entry.getJSONObject("index")
        val tmp = File(ctx.cacheDir, "${repo.id}-index.json")
        download(ctx, repo.base + index.getString("name"), tmp)
        if (!sha256(tmp).equals(index.getString("sha256"), ignoreCase = true)) throw SecurityException("index-v2.json hash mismatch")
        tmp.copyTo(indexFile(ctx, repo), overwrite = true)
        tmp.delete()
        prefs.edit().putLong("${repo.id}.timestamp", timestamp).apply()
        // "Was ist neu" per version (scripts/update.sh). Display text only, outside the signed index; optional.
        for (name in NOTES) {
            try { download(ctx, "${repo.base}/$name", notesFile(ctx, repo, name)) } catch (e: Exception) { Log.w(TAG, "${repo.id} $name: ${e.message}") }
        }
    }

    private fun indexFile(ctx: Context, repo: Repo) = File(ctx.filesDir, "${repo.id}-index-v2.json")
    private fun notesFile(ctx: Context, repo: Repo, name: String) = File(ctx.filesDir, "${repo.id}-$name")
    private fun notes(ctx: Context, repo: Repo, name: String) =
        notesFile(ctx, repo, name).takeIf { it.exists() }?.readText()?.takeIf { runCatching { JSONObject(it) }.isSuccess } ?: "{}"

    /** Cached repos the user may see: the private one only while logged in. */
    private fun cached(ctx: Context) = all.filter { !it.private || Account.credentials(ctx) != null }
        .mapNotNull { repo -> indexFile(ctx, repo).takeIf { it.exists() }?.let { repo to it.readText() } }

    fun forget(ctx: Context, repo: Repo) {
        indexFile(ctx, repo).delete()
        NOTES.forEach { notesFile(ctx, repo, it).delete() }
        ctx.getSharedPreferences("repos", Context.MODE_PRIVATE).edit().remove("${repo.id}.timestamp").apply()
    }

    /** For the UI: [{id, base, index, notes, notesEn}]. */
    fun reposJson(ctx: Context) = cached(ctx).joinToString(",", "[", "]") { (repo, index) ->
        """{"id":${JSONObject.quote(repo.id)},"base":${JSONObject.quote(repo.base)},"index":$index,"notes":${notes(ctx, repo, NOTES[0])},"notesEn":${notes(ctx, repo, NOTES[1])}}"""
    }

    /** Every version of every app in the cached repos, newest first. */
    private fun versions(ctx: Context): Map<String, List<Version>> {
        val out = HashMap<String, List<Version>>()
        for ((repo, text) in cached(ctx)) {
            val packages = JSONObject(text).getJSONObject("packages")
            for (pkg in packages.keys()) {
                val app = packages.getJSONObject(pkg)
                val versions = app.getJSONObject("versions")
                val names = app.getJSONObject("metadata").optJSONObject("name")
                val name = names?.let { n -> n.optString("de").ifEmpty { n.optString("en-US") } }.orEmpty().ifEmpty { pkg }
                val list = versions.keys().asSequence().map { versions.getJSONObject(it) }.map { v ->
                    val file = v.getJSONObject("file")
                    val manifest = v.getJSONObject("manifest")
                    val signer = manifest.optJSONObject("signer")?.optJSONArray("sha256")?.optString(0)
                    Version(pkg, manifest.getLong("versionCode"), repo.base + file.getString("name"), file.getString("sha256"), name, signer)
                }.sortedByDescending { it.code }.toList()
                if (list.isNotEmpty()) out[pkg] = list
            }
        }
        return out
    }

    /** Newest version of every app in the cached repos. */
    fun latest(ctx: Context): Map<String, Version> = versions(ctx).mapValues { it.value.first() }

    /** One specific version, for going back to an older one. */
    fun version(ctx: Context, pkg: String, code: Long): Version? = versions(ctx)[pkg]?.firstOrNull { it.code == code }

    fun installedCode(pm: PackageManager, pkg: String): Long? =
        try { pm.getPackageInfo(pkg, 0).longVersionCode } catch (e: PackageManager.NameNotFoundException) { null }

    /** For the UI: {packageName: versionCode} of the store's apps that are installed. */
    fun installedJson(ctx: Context): String {
        val out = JSONObject()
        for (pkg in latest(ctx).keys) installedCode(ctx.packageManager, pkg)?.let { out.put(pkg, it) }
        return out.toString()
    }

    /** For the UI: installed apps signed with another key than the store's version (["pkg", ...]). Android refuses
     *  to update them; the user has to uninstall them once (e.g. after an app got a new signing key). */
    fun conflictsJson(ctx: Context): String =
        org.json.JSONArray(latest(ctx).values.filter { otherSigner(ctx.packageManager, it) }.map { it.pkg }).toString()

    /** Installed apps with a newer version in the store; apps held on an older version are left alone. */
    fun updates(ctx: Context) = latest(ctx).values.filter { v ->
        Prefs.held(ctx, v.pkg) == null && installedCode(ctx.packageManager, v.pkg)?.let { it < v.code } ?: false
            && !otherSigner(ctx.packageManager, v) // can never update in place: the user reinstalls it by hand
    }

    /** Android 12+ updates this app without asking: this store installed it (and, 14+, no other store owns its updates). */
    fun silent(ctx: Context, pkg: String): Boolean {
        if (android.os.Build.VERSION.SDK_INT < 31) return false
        val src = try { ctx.packageManager.getInstallSourceInfo(pkg) } catch (e: PackageManager.NameNotFoundException) { return false }
        if (src.installingPackageName != ctx.packageName) return false
        return android.os.Build.VERSION.SDK_INT < 34 || src.updateOwnerPackageName.let { it == null || it == ctx.packageName }
    }

    /** The installed app is signed with another key than this store version: Android refuses the update. */
    fun otherSigner(pm: PackageManager, v: Version): Boolean {
        val signer = v.signer ?: return false
        if (installedCode(pm, v.pkg) == null) return false
        val cert = signer.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
        return !pm.hasSigningCertificate(v.pkg, cert, PackageManager.CERT_INPUT_SHA256)
    }

    /** GET with the repo password, but only for the private repo: it is never sent anywhere else. */
    /** [from] > 0: ask for the rest of a file from that byte on (206, or 416 when there is nothing left). */
    private fun open(ctx: Context, url: String, from: Long = 0L): HttpURLConnection {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.setRequestProperty("User-Agent", UA)
        if (from > 0) c.setRequestProperty("Range", "bytes=$from-")
        if (url.startsWith("$PRIVATE_BASE/")) Account.credentials(ctx)?.let { (user, pass) ->
            val token = Base64.encodeToString("$user:$pass".toByteArray(), Base64.NO_WRAP)
            c.setRequestProperty("Authorization", "Basic $token")
        }
        when (c.responseCode) {
            200 -> return c
            206, 416 -> if (from > 0) return c else { c.disconnect(); throw IOException("HTTP ${c.responseCode} for $url") }
            401 -> { c.disconnect(); throw AuthException() }
            else -> { c.disconnect(); throw IOException("HTTP ${c.responseCode} for $url") }
        }
    }

    /** resume: continue a partial [dest] where it stopped, if the server can (else it starts over). */
    fun download(ctx: Context, url: String, dest: File, resume: Boolean = false, progress: ((Long, Long) -> Unit)? = null) {
        val from = if (resume && dest.exists()) dest.length() else 0L
        val c = open(ctx, url, from)
        try {
            if (c.responseCode == 416) { dest.delete(); c.disconnect(); return download(ctx, url, dest, false, progress) }
            val append = c.responseCode == 206
            var done = if (append) from else 0L
            val total = if (c.contentLengthLong >= 0) done + c.contentLengthLong else -1L
            c.inputStream.use { input ->
                java.io.FileOutputStream(dest, append).use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        progress?.invoke(done, total)
                    }
                }
            }
        } finally {
            c.disconnect()
        }
    }

    /** Icons and screenshots of the private repo for the WebView, which cannot send the password itself. */
    fun fetchPrivate(ctx: Context, url: String): WebResourceResponse {
        val c = open(ctx, url)
        return WebResourceResponse(c.contentType?.substringBefore(';') ?: "application/octet-stream", null, c.inputStream)
    }

    fun sha256(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    fun sha256(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }
}
