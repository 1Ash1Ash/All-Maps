pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // esbuild (bündelt die Oberfläche fürs Release, siehe app/build.gradle.kts) gibt es nur als npm-Paket
        ivy("https://registry.npmjs.org/@esbuild") {
            patternLayout { artifact("[module]/-/[module]-[revision].tgz") }
            metadataSources { artifact() }
            content { includeGroup("esbuild") }
        }
    }
}
rootProject.name = "All-Maps"
include(":app")
