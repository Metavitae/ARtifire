plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.metavitae.artifire"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.metavitae.artifire"
        minSdk = 29
        targetSdk = 34
        versionCode = 5
        versionName = "0.5.0"
    }
    // Test-only key (not a release key) kept in the repo so every CI build installs over the last one.
    signingConfigs {
        getByName("debug") {
            storeFile = file("artifire-debug.jks")
            storePassword = "android"
            keyAlias = "artifire"
            keyPassword = "android"
        }
    }
    buildTypes { getByName("debug") { signingConfig = signingConfigs.getByName("debug") } }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    androidResources { noCompress += listOf("ogg") }
}

dependencies {
    implementation(project(":kithe-link"))
    // 0.5.0: the tower stands on a real table (founder Nov 29: "We need to see it in AR"); same Google AR as PONGAR
    implementation("com.google.ar:core:1.44.0")
}
