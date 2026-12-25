package de.yfserver.apps

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.Window
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.JsResult
import android.webkit.WebResourceRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import kotlin.concurrent.thread

/** Shows the store UI (../web, the same files as apps.yfserver.de) and gives it window.YFNative. */
class MainActivity : Activity() {
    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    /** Explicit theme chosen in the web UI (null = follow system dark mode). */
    private var webDark: Boolean? = null
    /** Waiting for the "install unknown apps" setting: package and version (null = newest). */
    private var pendingInstall: Pair<String, Long?>? = null
    /** Going back to an older version: waiting for the uninstall of the newer one. */
    private var pendingDowngrade: Pair<String, Long?>? = null
    /** Status bar height in CSS px: the page draws behind the status bar and pads its content by this (--st-top).
     *  Pushed on every inset change and read by app.js at start (YFNative.statusBar), so neither order loses it. */
    @Volatile private var statusBar = 0f
    private val assets by lazy {
        WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        requestWindowFeature(Window.FEATURE_NO_TITLE) // the page has its own header
        // True edge-to-edge on Android 10–14 too (Android 15+ enforces it; on Android 13 / Tab S7+
        // Theme.DeviceDefault otherwise paints a solid blue status bar above the WebView).
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
        } else @Suppress("DEPRECATION") {
            window.decorView.systemUiVisibility = window.decorView.systemUiVisibility or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        }
        val dark = isSystemDark()
        val background = bgColor(dark)
        web = WebView(this).apply {
            setBackgroundColor(background)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true // theme choice of yfserver.js
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportZoom(false)
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER // no stretch at the top/bottom edge, feels like an app, not a browser
            addJavascriptInterface(Bridge(), "YFNative")
            webViewClient = Client()
            webChromeClient = Chrome() // without one confirm() returns false at once: no dialog, nothing happens
        }
        // Edge to edge: the page (with its colored light at the top) runs behind the status bar and keeps its content
        // clear of it via --st-top (store.css, blurred strip under the status icons); the other bars get padding.
        root = FrameLayout(this).apply { setBackgroundColor(background); addView(web) }
        root.setOnApplyWindowInsetsListener { v, insets ->
            val top: Int
            if (Build.VERSION.SDK_INT >= 30) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(bars.left, 0, bars.right, bars.bottom)
                top = bars.top
            } else @Suppress("DEPRECATION") {
                v.setPadding(insets.systemWindowInsetLeft, 0, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                top = insets.systemWindowInsetTop
            }
            statusBar = top / resources.displayMetrics.density
            setStatusBarCss()
            insets
        }
        setContentView(root)
        applySystemBars(dark)
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
            }
        }

        Installer.waiting = { pkg -> runOnUiThread { js("yfStore.progress(${JSONObject.quote(pkg)}, 'confirm')") } }
        Installer.finished = { pkg -> runOnUiThread { js("yfStore.progress(${JSONObject.quote(pkg)}, null); yfStore.refresh()") } }
        Installer.progress = { pkg, f -> runOnUiThread { js("window.yfStore && yfStore.progress(${JSONObject.quote(pkg)}, ${f ?: "null"})") } }
        Installer.failed = { name, msg -> runOnUiThread {
            if (!isFinishing) AlertDialog.Builder(this).setTitle("$name: Update fehlgeschlagen").setMessage(msg).setPositiveButton("OK", null).show()
        } }
        UpdateJob.schedule(this)
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html")
        refresh()
    }

    override fun onResume() {
        super.onResume()
        // Back from the "install unknown apps" setting, or apps were removed elsewhere
        pendingInstall?.let { (pkg, code) -> if (packageManager.canRequestPackageInstalls()) { pendingInstall = null; install(pkg, code) } }
        // Back from the uninstall dialog: install the older version, unless the user kept the app
        pendingDowngrade?.let { (pkg, code) ->
            pendingDowngrade = null
            if (Repos.installedCode(packageManager, pkg) == null) install(pkg, code)
            else Prefs.hold(this, pkg, null) // kept the app: automatic updates stay on
        }
        js("window.yfStore && yfStore.refresh()")
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applySystemBars(webDark ?: isSystemDark(newConfig))
    }

    private fun isSystemDark(cfg: Configuration = resources.configuration) =
        cfg.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

    private fun bgColor(dark: Boolean) = if (dark) 0xFF0A0A0B.toInt() else 0xFFFAFAF9.toInt()

    private fun applySystemBars(dark: Boolean) {
        val bg = bgColor(dark)
        window.setBackgroundDrawable(ColorDrawable(bg))
        if (::root.isInitialized) root.setBackgroundColor(bg)
        if (::web.isInitialized) web.setBackgroundColor(bg)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 30) {
            val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.decorView.windowInsetsController?.setSystemBarsAppearance(if (dark) 0 else light, light)
        } else @Suppress("DEPRECATION") {
            val flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            window.decorView.systemUiVisibility = if (dark) window.decorView.systemUiVisibility and flags.inv()
                else window.decorView.systemUiVisibility or flags
        }
    }

    @Deprecated("Android 12 and older")
    override fun onBackPressed() = back()

    private fun back() {
        if (web.canGoBack()) web.goBack() else finish()
    }

    private fun js(code: String) = web.evaluateJavascript(code, null)

    private fun setStatusBarCss() = js("document.documentElement.style.setProperty('--st-top', '${statusBar}px')")

    private fun refresh() = thread {
        Repos.refresh(this)
        runOnUiThread {
            js("window.yfStore && yfStore.refresh()")
            // Installs started before this screen (automatic updates) show their progress too
            for ((pkg, f) in Installer.running()) js("window.yfStore && yfStore.progress(${JSONObject.quote(pkg)}, $f)")
        }
    }

    /** code: an older version (the app is then held there, no automatic updates); null = the newest. */
    private fun install(pkg: String, code: Long? = null) {
        if (!packageManager.canRequestPackageInstalls()) {
            // Android asks once whether this app may install apps
            pendingInstall = pkg to code
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
            return
        }
        // Waiting for a confirmation the user cancelled or swiped away: show Android's screen again instead of a new download
        if (code == null) Installer.confirms[pkg]?.let { confirm ->
            if (packageManager.packageInstaller.mySessions.any { it.appPackageName == pkg }) {
                try { startActivity(confirm); return } catch (e: Exception) { }
            }
            Installer.confirms.remove(pkg)
        }
        val newest = Repos.latest(this)[pkg]?.code
        Prefs.hold(this, pkg, code?.takeIf { it != newest })
        val have = Repos.installedCode(packageManager, pkg)
        if (code != null && have != null && have > code) {
            // Android cannot install an older version over a newer one: uninstall first (Android asks), then onResume installs.
            pendingDowngrade = pkg to code
            uninstall(pkg)
            return
        }
        val v = (if (code == null) Repos.latest(this)[pkg] else Repos.version(this, pkg, code))
        if (v != null && Repos.otherSigner(packageManager, v)) {
            // Signed with another key (e.g. installed before it came to the store): Android only installs it fresh
            AlertDialog.Builder(this)
                .setTitle(tr("${v.name} neu installieren?", "Reinstall ${v.name}?"))
                .setMessage(tr("Die installierte Version hat einen anderen Signaturschlüssel, Android kann sie nicht aktualisieren. " +
                    "${v.name} wird zuerst deinstalliert, die Daten der App gehen dabei verloren.",
                    "The installed version has a different signing key, so Android cannot update it. " +
                    "${v.name} is uninstalled first, and the data of the app will be lost."))
                .setPositiveButton(tr("Neu installieren", "Reinstall")) { _, _ -> pendingDowngrade = pkg to code; uninstall(pkg) }
                .setNegativeButton(tr("Abbrechen", "Cancel"), null)
                .show()
            return
        }
        Installer.install(this, pkg, code)
    }

    /** Android's own uninstall dialog; the result shows in onResume (installed list refreshed). */
    private fun uninstall(pkg: String) {
        try { startActivity(Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkg"))) } catch (e: Exception) { pendingDowngrade = null }
    }

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url.toString()
            if (url.startsWith("${Repos.PRIVATE_BASE}/")) {
                return try { Repos.fetchPrivate(this@MainActivity, url) } catch (e: Exception) { null }
            }
            return assets.shouldInterceptRequest(request.url)
        }

        // Everything outside the bundled UI (GitHub, yfserver.de, screenshots) opens in the browser.
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == "appassets.androidplatform.net") return false
            try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (e: Exception) { }
            return true
        }
    }

    /** confirm()/alert() of the page as a plain dialog: no "The page at https://appassets… says" title, buttons in our language. */
    private inner class Chrome : WebChromeClient() {
        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity).setMessage(message)
                .setPositiveButton("OK") { _, _ -> result.confirm() }
                .setNegativeButton(tr("Abbrechen", "Cancel")) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity).setMessage(message)
                .setPositiveButton("OK") { _, _ -> result.confirm() }
                .setOnCancelListener { result.confirm() }
                .show()
            return true
        }
    }

    /** window.YFNative, see the contract at the top of web/app.js. Runs on a WebView thread. */
    private inner class Bridge {
        private val ctx get() = this@MainActivity

        @JavascriptInterface fun repos() = Repos.reposJson(ctx)
        @JavascriptInterface fun installed() = Repos.installedJson(ctx)
        @JavascriptInterface fun conflicts() = Repos.conflictsJson(ctx)
        @JavascriptInterface fun install(pkg: String) = runOnUiThread { ctx.install(pkg) }
        /** code as a string: JS numbers would arrive as doubles. */
        @JavascriptInterface fun installVersion(pkg: String, code: String) = runOnUiThread { ctx.install(pkg, code.toLong()) }
        @JavascriptInterface fun uninstall(pkg: String) = runOnUiThread { Prefs.hold(ctx, pkg, null); ctx.uninstall(pkg) }
        @JavascriptInterface fun held() = Prefs.heldJson(ctx)
        @JavascriptInterface fun history() = History.json(ctx)
        @JavascriptInterface fun statusBar() = statusBar
        @JavascriptInterface fun setTheme(dark: Boolean) = runOnUiThread {
            webDark = dark
            applySystemBars(dark)
        }
        @JavascriptInterface fun open(pkg: String) = runOnUiThread {
            packageManager.getLaunchIntentForPackage(pkg)?.let { startActivity(it) }
        }
        @JavascriptInterface fun check() { refresh() }

        @JavascriptInterface fun account(): String = JSONObject()
            .put("user", Account.user(ctx) ?: JSONObject.NULL)
            .put("loggedIn", Account.credentials(ctx) != null)
            .put("error", Repos.loginError ?: JSONObject.NULL)
            .toString()

        @JavascriptInterface fun login(user: String, pass: String) {
            Account.save(ctx, user.trim(), pass)
            Repos.loginError = null
            refresh()
        }

        @JavascriptInterface fun logout() {
            Account.clear(ctx)
            Repos.forget(ctx, Repos.all.first { it.private })
            Repos.loginError = null
            runOnUiThread { js("yfStore.refresh()") }
        }

        @JavascriptInterface fun settings(): String = JSONObject()
            .put("autoUpdate", Prefs.autoUpdate(ctx))
            .put("wifiOnly", Prefs.wifiOnly(ctx))
            .put("silentPossible", Build.VERSION.SDK_INT >= 31)
            .put("version", packageManager.getPackageInfo(packageName, 0).versionName)
            .toString()

        @JavascriptInterface fun setSetting(key: String, value: Boolean) {
            Prefs.set(ctx, key, value)
            UpdateJob.schedule(ctx)
        }
    }
}
