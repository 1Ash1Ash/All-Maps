import java.time.Instant
import java.time.temporal.ChronoUnit

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.umsicht"
    compileSdk = 35

    buildFeatures { buildConfig = true }

    defaultConfig {
        applicationId = "app.umsicht"
        minSdk = 26
        targetSdk = 35
        versionCode = 63
        versionName = "1.62"
        // Erstellzeitpunkt dieser Version (UTC, sekundengenau) – wird in der App hinter der Versionsnummer gezeigt
        buildConfigField("String", "BUILD_TIME", "\"${Instant.now().truncatedTo(ChronoUnit.SECONDS)}\"")
    }

    // Fester Release-Schlüssel (GitHub-Secret UMSICHT_KEYSTORE): damit lassen sich Updates
    // direkt über die installierte App installieren. Ohne Schlüssel: Debug-Signatur.
    val releaseKeystore = System.getenv("UMSICHT_KEYSTORE_FILE")?.let { file(it) }?.takeIf { it.exists() }
    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = releaseKeystore
                storePassword = System.getenv("UMSICHT_KEYSTORE_PASSWORD") ?: "umsicht-release"
                keyAlias = "umsicht"
                keyPassword = System.getenv("UMSICHT_KEYSTORE_PASSWORD") ?: "umsicht-release"
            }
        }
    }

    // Rechenkern der eigenen Stimmen: nur Prozessoren echter Handys mitliefern (x86_64 ist der Emulator; zum Testen der fertigen Version: -Pemulator)
    buildTypes {
        debug { ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64") } }
        release {
            ndk { abiFilters += if (project.hasProperty("emulator")) listOf("x86_64") else listOf("arm64-v8a", "armeabi-v7a") }
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName(if (releaseKeystore != null) "release" else "debug")
        }
    }
    // Bibliotheken gepackt (kleinerer Download), die Stimme ungepackt (wird direkt aus der App gelesen)
    packaging { jniLibs { useLegacyPackaging = true } }
    androidResources { noCompress += "onnx" }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.exifinterface:exifinterface:1.4.2")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.23.2")
}

// Die Funktionsliste in der App (Über die App) muss zu jeder neuen Version durchgesehen sein: FEATURES_FOR in features.js nicht älter als versionName
val checkFeatureList by tasks.registering {
    val list = file("src/main/assets/www/js/features.js")
    val version = android.defaultConfig.versionName ?: ""
    inputs.file(list)
    inputs.property("version", version)
    doLast {
        fun num(v: String) = v.split('.').map { it.toIntOrNull() ?: 0 }.let { it.getOrElse(0) { 0 } * 100000 + it.getOrElse(1) { 0 } * 100 + it.getOrElse(2) { 0 } }
        val listed = Regex("FEATURES_FOR = '([^']+)'").find(list.readText())?.groupValues?.get(1) ?: ""
        check(num(listed) >= num(version)) { "features.js beschreibt Version $listed, gebaut wird $version: Funktionsliste ergänzen und FEATURES_FOR anpassen" }
    }
}
tasks.named("preBuild") { dependsOn(checkFeatureList) }
