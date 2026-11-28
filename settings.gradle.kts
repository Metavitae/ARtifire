pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories { google(); mavenCentral() }
}
rootProject.name = "ARtifire"
include(":app")
// Kithe Link: copied from ARTAR (its copy from Classic Casino 81b5491); never edited there. For venue play later.
include(":kithe-link")
