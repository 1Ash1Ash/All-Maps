import com.android.build.api.artifact.SingleArtifact
import java.security.MessageDigest
import java.time.Instant
import java.time.temporal.ChronoUnit
import javax.inject.Inject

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
        versionCode = 70
        versionName = "1.69"
        // Erstellzeitpunkt dieser Version (UTC, sekundengenau) – wird in der App hinter der Versionsnummer gezeigt
        buildConfigField("String", "BUILD_TIME", "\"${Instant.now().truncatedTo(ChronoUnit.SECONDS)}\"")
        // Nur für Prüfungen im Emulator (-Pemulator): Oberfläche der fertigen Version untersuchbar. Sonst immer false
        buildConfigField("boolean", "EMULATOR", "${project.hasProperty("emulator")}")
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

// Oberfläche fürs Release bündeln: aus gut 50 einzelnen Programmdateien werden wenige, ohne Kommentare und Leerraum.
// Das Handy muss beim Start viel weniger lesen und die App ist rund 40 % eher bedienbar. Der Quelltext bleibt, wie er ist; die Debug-Version nutzt ihn direkt.
// Namen von Funktionen bleiben erhalten, damit gemeldete Fehler lesbar sind.
abstract class BundleWeb @Inject constructor(private val exec: ExecOperations, private val files: FileSystemOperations, private val archives: ArchiveOperations) : DefaultTask() {
    @get:InputFiles @get:PathSensitive(PathSensitivity.NONE) abstract val tool: ConfigurableFileCollection
    @get:Input abstract val sha256: Property<String>
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val input: DirectoryProperty
    @get:OutputDirectory abstract val output: DirectoryProperty

    @TaskAction fun run() {
        val pack = tool.singleFile
        val sum = MessageDigest.getInstance("SHA-256").digest(pack.readBytes()).joinToString("") { "%02x".format(it) }
        check(sum == sha256.get()) { "esbuild: Prüfsumme stimmt nicht ($sum)" }
        files.sync { from(archives.tarTree(archives.gzip(pack))); into(temporaryDir) }
        val bin = temporaryDir.walk().first { it.isFile && (it.name == "esbuild" || it.name == "esbuild.exe") }.apply { setExecutable(true) }
        val src = input.get().asFile; val out = output.get().asFile
        files.sync { from(src) { exclude("www/js/**", "www/lib/opening_hours.js"); include("**/*") }; from(src) { include("www/js/boot.js") }; into(out) }
        fun esbuild(vararg a: String) { exec.exec { workingDir = src.resolve("www"); commandLine(listOf(bin.path) + a + listOf("--format=esm", "--target=chrome93", "--charset=utf8", "--legal-comments=inline", "--log-level=warning")) } }
        esbuild("js/app.js", "--bundle", "--splitting", "--minify-whitespace", "--minify-syntax", "--external:../lib/*", "--outdir=${out.resolve("www/js").path}")
        // Unsichtbare Seite für Assistenten-Apps: eigene Datei, damit die Karte davon nichts mitlädt
        esbuild("js/assisthost.js", "--bundle", "--minify-whitespace", "--minify-syntax", "--external:../lib/*", "--outfile=${out.resolve("www/js/assisthost.js").path}")
        esbuild("lib/opening_hours.js", "--minify", "--outfile=${out.resolve("www/lib/opening_hours.js").path}")
        // Vorab laden: app.js und die Teile, die es sofort braucht (statt der einzelnen Quelldateien)
        val js = out.resolve("www/js"); val need = linkedSetOf("app.js"); val todo = ArrayDeque(need)
        while (todo.isNotEmpty()) for (m in Regex("(?:from|import)\\s*\"\\./(chunk-[A-Z0-9]+\\.js)\"").findAll(js.resolve(todo.removeFirst()).readText())) if (need.add(m.groupValues[1])) todo.add(m.groupValues[1])
        val index = out.resolve("www/index.html"); val html = index.readText(); val line = Regex("<link rel=\"modulepreload\" href=\"[^\"]*\">\\n"); val first = line.find(html)
        check(first != null && js.resolve("app.js").length() > 100_000) { "Oberfläche nicht gebündelt" }
        index.writeText(line.replace(html.substring(0, first!!.range.first) + "@@" + html.substring(first.range.first), "").replace("@@", need.joinToString("") { "<link rel=\"modulepreload\" href=\"js/$it\">\n" }))
    }
}
val esbuildVersion = "0.28.2"
val esbuildSums = mapOf(
    "linux-x64" to "9573bb2233aab0f9ea7647d5cca9726113cc1768de61d66b17267f4db84488f6",
    "linux-arm64" to "a96dbfa41d3ef5dbd1ef22b1c10d5187be9267e86093a870f06402a7ec931596",
    "darwin-arm64" to "1980cde09749094452b20d36ff267585ccb3f72749c7bc97291cd9996ccf5a2a",
    "darwin-x64" to "abb6a7a895aaf2cc0df36fecc3bf0042479ffec51a643a056d54e9109f27db55",
    "win32-x64" to "7286c3611b6f1f4c4d9ec90adcbc478407ff0d28ead96567f361d53e67613e19",
)
val esbuildSystem = System.getProperty("os.name").lowercase().let { if ("win" in it && "darwin" !in it) "win32" else if ("mac" in it) "darwin" else "linux" } + if (System.getProperty("os.arch") == "aarch64") "-arm64" else "-x64"
val esbuildPack = configurations.create("esbuildPack") { isCanBeConsumed = false; isTransitive = false }
dependencies { esbuildPack("esbuild:$esbuildSystem:$esbuildVersion@tgz") }
androidComponents.onVariants(androidComponents.selector().withBuildType("release")) { variant ->
    val bundle = tasks.register<BundleWeb>("bundleWeb") { tool.from(esbuildPack); sha256.set(esbuildSums[esbuildSystem] ?: "") }
    variant.artifacts.use(bundle).wiredWithDirectories(BundleWeb::input, BundleWeb::output).toTransform(SingleArtifact.ASSETS)
}
