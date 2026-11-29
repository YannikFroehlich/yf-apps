// yfserver Apps: Android shell around the store UI in ../web (the same files as apps.yfserver.de).
// AGP 9 compiles Kotlin itself (built-in Kotlin), no kotlin-android plugin needed.
plugins {
    id("com.android.application") version "9.2.1"
}

// Version = number of commits, so every release installs over the previous one. Without git: 1.
val commits = runCatching {
    providers.exec { commandLine("git", "rev-list", "--count", "HEAD") }.standardOutput.asText.get().trim().toInt()
}.getOrDefault(1)

android {
    namespace = "de.yfserver.apps"
    compileSdk = 36
    defaultConfig {
        applicationId = "de.yfserver.apps"
        minSdk = 29
        targetSdk = 36
        versionCode = commits
        versionName = "1.0.$commits"
    }
    sourceSets {
        getByName("main") { assets.srcDirs("../web") }
    }
    // Release key from the CI secrets (release-app.yml); local release builds without it stay unsigned.
    signingConfigs {
        System.getenv("ANDROID_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }?.let { path ->
            create("release") {
                storeFile = file(path)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        release { signingConfig = signingConfigs.findByName("release") }
    }
}

dependencies {
    // WebViewAssetLoader: serves the bundled UI under https://appassets.androidplatform.net
    implementation("androidx.webkit:webkit:1.12.1")
}
