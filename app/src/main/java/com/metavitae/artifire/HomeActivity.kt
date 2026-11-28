package com.metavitae.artifire

import android.app.Activity
import android.content.Intent
import android.media.AudioManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.View
import android.view.WindowManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView

/**
 * Home: the name, the piece sheet, PLAY, and the opening's controls. PLAY opens assets/web/game.html in the same
 * WebView (founder, Nov 28 2026: route 1, the solo game on the phone screen). Back from the game returns Home.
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
            /** phone on silent or vibrate: the game makes no sound */
            @JavascriptInterface fun loud(): Boolean = getSystemService(AudioManager::class.java).ringerMode == AudioManager.RINGER_MODE_NORMAL
            @JavascriptInterface fun buzz(ms: Int) { runCatching { getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createOneShot(ms.coerceIn(5, 300).toLong(), VibrationEffect.DEFAULT_AMPLITUDE)) } }
            @JavascriptInterface fun replay() { ui.post { startActivity(Intent(this@HomeActivity, IntroActivity::class.java).putExtra(IntroActivity.FORCE, true)); finish() } }
        }, "Android")
        setContentView(w); web = w
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        w.loadUrl(Web.BASE + "pieces.html?home=1")
    }

    @Deprecated("Back from the game goes Home")
    @Suppress("DEPRECATION")
    override fun onBackPressed() { val w = web; if (w != null && w.canGoBack()) w.goBack() else super.onBackPressed() }

    override fun onDestroy() { super.onDestroy(); web?.destroy() }
}
