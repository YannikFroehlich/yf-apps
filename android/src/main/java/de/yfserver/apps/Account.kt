package de.yfserver.apps

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Login for the private repo. User and password are encrypted with an AES key in the Android Keystore. */
object Account {
    private const val ALIAS = "yf-apps-credentials"
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("account", Context.MODE_PRIVATE)

    fun user(ctx: Context): String? = prefs(ctx).getString("user", null)

    fun save(ctx: Context, user: String, pass: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        val sealed = cipher.iv + cipher.doFinal("$user\n$pass".toByteArray())
        prefs(ctx).edit().putString("user", user).putString("sealed", Base64.encodeToString(sealed, Base64.NO_WRAP)).apply()
    }

    fun clear(ctx: Context) = prefs(ctx).edit().clear().apply()

    fun credentials(ctx: Context): Pair<String, String>? {
        val sealed = prefs(ctx).getString("sealed", null)?.let { Base64.decode(it, Base64.NO_WRAP) } ?: return null
        return try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, 12))
            val (user, pass) = String(cipher.doFinal(sealed, 12, sealed.size - 12)).split("\n", limit = 2)
            user to pass
        } catch (e: Exception) {
            null // key gone (e.g. restored onto another device): log in again
        }
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
        }.generateKey()
    }
}

/** The two settings the UI shows. */
object Prefs {
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("settings", Context.MODE_PRIVATE)
    fun autoUpdate(ctx: Context) = prefs(ctx).getBoolean("autoUpdate", true)
    fun wifiOnly(ctx: Context) = prefs(ctx).getBoolean("wifiOnly", true)
    fun set(ctx: Context, key: String, value: Boolean) {
        if (key == "autoUpdate" || key == "wifiOnly") prefs(ctx).edit().putBoolean(key, value).apply()
    }

    /** An app the user went back to an older version of: no automatic updates until they update it by hand. */
    fun held(ctx: Context, pkg: String): Long? = prefs(ctx).getLong("hold:$pkg", -1).takeIf { it >= 0 }
    fun hold(ctx: Context, pkg: String, code: Long?) = prefs(ctx).edit().apply {
        if (code == null) remove("hold:$pkg") else putLong("hold:$pkg", code)
    }.apply()
    fun heldJson(ctx: Context) = org.json.JSONObject().apply {
        prefs(ctx).all.forEach { (k, v) -> if (k.startsWith("hold:")) put(k.removePrefix("hold:"), v) }
    }.toString()

    /** Beta channel per app: also offer (and auto-install) its beta versions. */
    fun beta(ctx: Context, pkg: String) = prefs(ctx).getBoolean("beta:$pkg", false)
    fun setBeta(ctx: Context, pkg: String, on: Boolean) = prefs(ctx).edit().putBoolean("beta:$pkg", on).apply()
    fun betaJson(ctx: Context) = org.json.JSONArray(prefs(ctx).all.filter { (k, v) -> k.startsWith("beta:") && v == true }
        .keys.map { it.removePrefix("beta:") }).toString()
}
