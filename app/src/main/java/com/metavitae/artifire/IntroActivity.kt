package com.metavitae.artifire

import android.app.Activity
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView

/**
 * "Kithe presents ARtifire" (concept A, founder's pick Nov 28 2026: the K only exists from one angle), about 12.6 s,
 * at every open of the app, before Home. Drawn in 3D by assets/web/intro.html with the game's own pieces and Kithe's
 * real 3D logo. The page is silent; the app plays res/raw/intro_music.ogg, original music made by CC from real recorded
 * CC0 instruments (brass, strings, harp, timpani, electric guitar and bass, drums; tools/make_intro_music.py).
 * One tap skips (0.3 s fade). "Opening on / off" on Home. Android "Remove animations": no opening. Phone on silent: no sound.
 */
class IntroActivity : Activity() {
    private var web: WebView? = null
    private var mp: MediaPlayer? = null
    private val ui = Handler(Looper.getMainLooper())
    @Volatile private var finished = false

    companion object {
        const val FORCE = "force"   // Home's "watch the opening" plays it even when switched off
        fun isOn(a: Activity) = Web.prefs(a).getBoolean("opening", true)
        fun setOn(a: Activity, on: Boolean) = Web.prefs(a).edit().putBoolean("opening", on).apply()
    }

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        val calm = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        if ((!isOn(this) && !intent.getBooleanExtra(FORCE, false)) || calm) { home(); return }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        val w = Web.make(this)
        w.addJavascriptInterface(object {
            @JavascriptInterface fun started() { ui.post { music() } }
            @JavascriptInterface fun done() { ui.post { home() } }
            @JavascriptInterface fun skip() { ui.post { fadeHome() } }
        }, "Android")
        setContentView(w); web = w
        w.loadUrl(Web.BASE + "intro.html")
        ui.postDelayed({ home() }, 20_000)   // never stuck on the opening
    }

    private fun music() {
        if (finished || mp != null) return
        if (getSystemService(AudioManager::class.java).ringerMode != AudioManager.RINGER_MODE_NORMAL) return
        mp = runCatching { MediaPlayer.create(this, R.raw.intro_music, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build(), 0) }.getOrNull()
        mp?.setVolume(0.95f, 0.95f); runCatching { mp?.start() }
    }

    /** a tap: picture and sound fade out in 0.3 s */
    private fun fadeHome() {
        if (finished) return
        val p = mp
        if (p != null) for (i in 1..6) ui.postDelayed({ runCatching { val v = 0.95f * (1f - i / 6f); p.setVolume(v, v) } }, i * 50L)
        web?.animate()?.alpha(0f)?.setDuration(300)?.start()
        ui.postDelayed({ home() }, 320)
    }

    private fun home() {
        if (finished) return
        finished = true
        ui.removeCallbacksAndMessages(null)
        mp?.let { runCatching { it.stop() }; it.release() }; mp = null
        startActivity(Intent(this, HomeActivity::class.java))
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
        finish()
    }

    @Deprecated("Back skips the opening")
    @Suppress("DEPRECATION")
    override fun onBackPressed() = fadeHome()
    override fun onPause() { super.onPause(); if (!isFinishing) mp?.pause() }
    override fun onResume() { super.onResume(); if (!finished) mp?.start() }
    override fun onDestroy() { super.onDestroy(); mp?.release(); mp = null; web?.destroy() }
}
