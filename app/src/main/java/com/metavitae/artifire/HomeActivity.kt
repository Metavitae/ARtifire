package com.metavitae.artifire

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView

/**
 * Home for now: the name, the piece sheet (every shape in the catalogue, turning) and the opening's controls.
 * No game yet: the founder has not asked for a prototype (Nov 27-28 2026).
 */
class HomeActivity : Activity() {
    private var web: WebView? = null
    private val ui = Handler(Looper.getMainLooper())

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        val w = Web.make(this)
        w.addJavascriptInterface(object {
            @JavascriptInterface fun openingOn(): Boolean = IntroActivity.isOn(this@HomeActivity)
            @JavascriptInterface fun setOpening(on: Boolean) = IntroActivity.setOn(this@HomeActivity, on)
            @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME
            @JavascriptInterface fun replay() { ui.post { startActivity(Intent(this@HomeActivity, IntroActivity::class.java).putExtra(IntroActivity.FORCE, true)); finish() } }
        }, "Android")
        setContentView(w); web = w
        w.loadUrl(Web.BASE + "pieces.html?home=1")
    }

    override fun onDestroy() { super.onDestroy(); web?.destroy() }
}
