package com.metavitae.artifire

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

/** One WebView for ARtifire's 3D pages (assets/web): served from the app's own https address so ES-module imports work. */
object Web {
    const val BASE = "https://appassets.androidplatform.net/assets/web/"

    @SuppressLint("SetJavaScriptEnabled")
    fun make(a: Activity): WebView {
        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(a)).build()
        val w = WebView(a)
        w.setBackgroundColor(Color.rgb(4, 7, 20))
        w.settings.javaScriptEnabled = true
        w.settings.mediaPlaybackRequiresUserGesture = false
        w.settings.domStorageEnabled = true   // the game keeps best scores and "how to play seen" in localStorage
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? = loader.shouldInterceptRequest(req.url)
        }
        return w
    }

    fun prefs(a: Activity) = a.getSharedPreferences("artifire", Activity.MODE_PRIVATE)
}
