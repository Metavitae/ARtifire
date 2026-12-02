package com.metavitae.artifire

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.opengl.GLSurfaceView
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.google.ar.core.ArCoreApk
import java.util.Locale

/**
 * ARtifire 0.5.0: one screen. No opening and no menus (founder, Nov 29: "Presentation is gone... the UI was meaningless").
 * The tower is the show: it builds itself, the count floats above it, its own lines warm as it leans.
 * When it falls: your count, your best, Again. A small ? reopens the how-to.
 */
class GameActivity : Activity() {
    companion object { const val H_NONE = 0; const val H_SEARCH = 1; const val H_TAP = 2; const val H_LOST = 3 }

    private lateinit var root: FrameLayout
    private var glv: GLSurfaceView? = null
    private var stage: Stage? = null
    private lateinit var count: TextView
    private lateinit var hintView: TextView
    private lateinit var endCard: LinearLayout
    private lateinit var howCard: LinearLayout
    private val ES = Locale.getDefault().language == "es"
    private fun T(en: String, es: String) = if (ES) es else en
    val density by lazy { resources.displayMetrics.density }
    private val prefs by lazy { getSharedPreferences("artifire", MODE_PRIVATE) }
    private lateinit var sfx: Sfx
    private var arOn = false
    private var started = false

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        sfx = Sfx(this)
        root = FrameLayout(this).apply { setBackgroundColor(Color.rgb(4, 7, 20)) }
        setContentView(root)
        val st = runCatching { ArCoreApk.getInstance().checkAvailability(this) }.getOrDefault(ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE)
        arOn = st == ArCoreApk.Availability.SUPPORTED_INSTALLED
        diary("ARtifire ${BuildConfig.VERSION_NAME} on ${Build.MODEL}: " + if (arOn) "Google AR" else "own stage, drag to walk around (Google AR: $st)")
        if (arOn && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) requestPermissions(arrayOf(Manifest.permission.CAMERA), 1)
        else start()
    }
    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        super.onRequestPermissionsResult(code, perms, res)
        if (res.firstOrNull() != PackageManager.PERMISSION_GRANTED) { arOn = false; diary("camera not allowed: own stage instead") }
        start()
    }

    private fun start() {
        if (started) return
        started = true
        val s = Stage(this, arOn); stage = s
        s.easy = prefs.getBoolean("easy", false); s.sizeM = prefs.getFloat("sizeM", Stage.SIZE_DEFAULT)
        diary("mode ${if (s.easy) "Easy (arrows)" else "Normal (no arrows)"} · tower ${"%.2f".format(java.util.Locale.US, s.sizeM)} m")
        glv = GLSurfaceView(this).apply {
            setEGLContextClientVersion(2); preserveEGLContextOnPause = true
            setEGLConfigChooser(8, 8, 8, 8, 16, 0)
            setRenderer(s); renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
            setOnTouchListener { _, e -> touch(e); true }
        }
        root.addView(glv, FrameLayout.LayoutParams(-1, -1))

        count = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 44f; typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
            setShadowLayer(18f, 0f, 0f, Color.rgb(57, 200, 255)); gravity = Gravity.CENTER; visibility = View.INVISIBLE
        }
        root.addView(count, FrameLayout.LayoutParams(-2, -2))

        hintView = TextView(this).apply {
            setTextColor(Color.argb(235, 255, 255, 255)); textSize = 15f; gravity = Gravity.CENTER
            setPadding(dp(18), dp(10), dp(18), dp(10)); background = pill(Color.argb(150, 4, 7, 20), Color.argb(90, 57, 200, 255))
            visibility = View.GONE
        }
        root.addView(hintView, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = dp(44) })

        val help = TextView(this).apply {
            text = "?"; setTextColor(Color.argb(200, 255, 255, 255)); textSize = 17f; gravity = Gravity.CENTER
            background = pill(Color.argb(110, 4, 7, 20), Color.argb(90, 57, 200, 255))
            setOnClickListener { showHow() }
        }
        root.addView(help, FrameLayout.LayoutParams(dp(40), dp(40), Gravity.TOP or Gravity.END).apply { topMargin = dp(20); rightMargin = dp(16) })

        endCard = card().also { root.addView(it, FrameLayout.LayoutParams(dp(280), -2, Gravity.CENTER)); it.visibility = View.GONE }
        howCard = card().also { root.addView(it, FrameLayout.LayoutParams(dp(300), -2, Gravity.CENTER)); it.visibility = View.GONE }
        if (!prefs.getBoolean("how5", false)) showHow()
    }

    override fun onResume() {
        super.onResume()
        if (!started) return
        if (arOn && stage?.resumeAr() == false) { arOn = false; diary("Google AR would not start") }
        glv?.onResume()
    }
    override fun onPause() { super.onPause(); glv?.onPause(); stage?.pauseAr() }
    override fun onDestroy() { super.onDestroy(); stage?.closeAr(); sfx.release() }

    private fun touch(e: MotionEvent) {
        val s = stage ?: return
        if (endCard.visibility == View.VISIBLE || howCard.visibility == View.VISIBLE) return
        // two fingers = pinch: in AR the tower's size (like SSGP), on the POCO's stage walk closer or further
        if (e.pointerCount >= 2) {
            val d = kotlin.math.hypot(e.getX(0) - e.getX(1), e.getY(0) - e.getY(1))
            when (e.actionMasked) {
                MotionEvent.ACTION_POINTER_DOWN -> { s.touch(3, 0f, 0f); pinchD = d; pinchFrom = if (arOn) s.sizeM else s.orbitZoom; pinching = true }
                MotionEvent.ACTION_MOVE -> if (pinching && pinchD > 10f) {
                    val k = d / pinchD
                    if (arOn) { s.sizeM = (pinchFrom * k * k).coerceIn(Stage.SIZE_MIN, Stage.SIZE_MAX); sizeHint(s.sizeM) }
                    else s.orbitZoom = (pinchFrom * k).coerceIn(0.5f, 3f)
                }
                MotionEvent.ACTION_POINTER_UP -> { pinching = false; if (arOn) { prefs.edit().putFloat("sizeM", s.sizeM).apply(); diary("tower size ${"%.2f".format(java.util.Locale.US, s.sizeM)} m") } }
            }
            return
        }
        if (pinching) { if (e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL) pinching = false; return }
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> s.touch(0, e.x, e.y)
            MotionEvent.ACTION_MOVE -> s.touch(1, e.x, e.y)
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> s.touch(2, e.x, e.y)
        }
    }
    private var pinchD = 0f; private var pinchFrom = 1f; private var pinching = false
    private val hideSize = Runnable { showHint(lastHint) }
    private fun sizeHint(m: Float) {
        hintView.text = T("Tower ", "Torre de ") + (if (m < 1f) "${(m * 100).toInt()} cm" else "%.1f m".format(java.util.Locale.US, m)) + T(" tall", " de alto")
        hintView.visibility = View.VISIBLE
        hintView.removeCallbacks(hideSize); hintView.postDelayed(hideSize, 1200)
    }

    // ---------------------------------------------------------------- from the game (GL thread)
    fun diary(line: String) = Diary.write(this, line)
    fun sound(id: Int, rate: Float, vol: Float) = sfx.play(id, rate, vol)
    fun buzz(ms: Int) { runCatching { getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createOneShot(ms.coerceIn(5, 300).toLong(), VibrationEffect.DEFAULT_AMPLITUDE)) } }

    private var lastHint = -1
    private var playing = false; private var firstPull = false
    fun hint(code: Int) {
        if (code == lastHint) return
        lastHint = code
        runOnUiThread { showHint(code) }
    }
    private fun showHint(code: Int) {
        val t = when (code) {
            H_SEARCH -> T("Point at a table and move the phone slowly", "Apunta a una mesa y mueve el teléfono despacio")
            H_TAP -> T("Tap to build the tower here", "Toca para levantar la torre aquí")
            H_LOST -> T("Lost the table: point back at it", "Se perdió la mesa: apunta de nuevo")
            else -> if (playing && !firstPull) (if (stage?.easy == true) T("Touch a piece · slide it the way an arrow shows", "Toca una pieza · deslízala hacia una flecha")
                     else T("Touch a piece · slide it the way it can come out", "Toca una pieza · deslízala por donde pueda salir")) else null
        }
        hintView.text = t ?: ""; hintView.visibility = if (t == null) View.GONE else View.VISIBLE
    }
    fun onRound() = runOnUiThread { endCard.visibility = View.GONE; playing = false; count.visibility = View.INVISIBLE }
    fun onPlay() = runOnUiThread { playing = true; firstPull = prefs.getInt("best", 0) > 0; showHint(lastHint.coerceAtLeast(0)) }
    fun onPulled(n: Int) = runOnUiThread { if (!firstPull) { firstPull = true; showHint(lastHint) }; count.animate().scaleX(1.25f).scaleY(1.25f).setDuration(90).withEndAction { count.animate().scaleX(1f).scaleY(1f).setDuration(160).start() }.start() }
    fun onStuck() = runOnUiThread { count.animate().translationXBy(dp(6).toFloat()).setDuration(40).withEndAction { count.animate().translationXBy(-dp(6).toFloat()).setDuration(80).start() }.start() }

    private var lastCount = -1
    fun countAt(at: FloatArray?, n: Int) {
        runOnUiThread {
            if (at == null) { count.visibility = View.INVISIBLE; return@runOnUiThread }
            if (n != lastCount) { lastCount = n; count.text = n.toString() }
            count.visibility = View.VISIBLE
            count.x = at[0] - count.width / 2f; count.y = at[1] - count.height
        }
    }

    fun onOver(fell: Boolean, pulled: Int) = runOnUiThread {
        playing = false; showHint(H_NONE)
        val key = if (stage?.easy == true) "best_easy" else "best"
        val best = prefs.getInt(key, 0); val isBest = pulled > best
        if (isBest) prefs.edit().putInt(key, pulled).apply()
        endCard.removeAllViews()
        endCard.addView(text(if (fell) T("It fell", "Se cayó") else T("Every piece!", "¡Todas las piezas!"), 16f, Color.argb(200, 255, 255, 255)))
        endCard.addView(text(pulled.toString(), 64f, Color.WHITE, light = true).apply { setShadowLayer(22f, 0f, 0f, Color.rgb(255, 154, 46)) })
        endCard.addView(text(T("pieces pulled", "piezas sacadas") + (if (stage?.easy == true) T(" · Easy", " · Fácil") else ""), 14f, Color.argb(170, 255, 255, 255)))
        endCard.addView(text(if (isBest) T("New best!", "¡Nuevo récord!") else T("Best ", "Récord ") + best, 15f, if (isBest) Color.rgb(255, 214, 120) else Color.argb(200, 255, 255, 255)).apply { setPadding(0, dp(12), 0, dp(18)) })
        endCard.addView(button(T("Again", "Otra vez")) { endCard.visibility = View.GONE; stage?.again() })
        endCard.alpha = 0f; endCard.visibility = View.VISIBLE; endCard.animate().alpha(1f).setStartDelay(250).setDuration(300).start()
    }

    private fun pullLine() = if (stage?.easy == true) T("Touch a piece, slide it out the way an arrow shows.", "Toca una pieza y deslízala hacia una flecha.")
        else T("Touch a piece, slide it out the way it can go. No arrows: look at what holds it.", "Toca una pieza y deslízala por donde pueda salir. Sin flechas: mira qué la sostiene.")
    private fun showHow() {
        howCard.removeAllViews()
        howCard.addView(text("ARtifire", 22f, Color.WHITE).apply { letterSpacing = 0.12f })
        val lines = if (arOn) listOf(
            T("Point at a table, tap: the tower builds itself.", "Apunta a una mesa y toca: la torre se levanta sola."),
            T("Walk around it. The pieces inside show through.", "Camina a su alrededor. Las piezas de adentro se ven."),
            pullLine(),
            T("Pinch with two fingers: a smaller or a giant tower.", "Pellizca con dos dedos: una torre más chica o gigante."),
            T("Wrong way: stuck, and the tower leans. Too much: it falls.", "Lado equivocado: se atora y la torre se inclina. Demasiado: se cae."))
        else listOf(
            T("Drag the empty space to walk around the tower. Pinch to come closer.", "Arrastra el espacio vacío para rodear la torre. Pellizca para acercarte."),
            pullLine(),
            T("Wrong way: stuck, and the tower leans. Too much: it falls.", "Lado equivocado: se atora y la torre se inclina. Demasiado: se cae."))
        for (l in lines) howCard.addView(text(l, 15f, Color.argb(225, 255, 255, 255)).apply { setPadding(0, dp(10), 0, 0) })
        howCard.addView(text(T("Pull as many as you can.", "Saca todas las que puedas."), 15f, Color.rgb(57, 200, 255)).apply { setPadding(0, dp(14), 0, dp(18)) })
        // Easy (arrows) or Normal (none): two pills, the chosen one lit
        val modes = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER; setPadding(0, 0, 0, dp(16)) }
        for ((isEasy, label) in listOf(false to T("Normal", "Normal"), true to T("Easy · arrows", "Fácil · flechas"))) {
            val on = (stage?.easy ?: false) == isEasy
            modes.addView(TextView(this).apply {
                text = label; textSize = 14f; gravity = Gravity.CENTER; setPadding(dp(16), dp(8), dp(16), dp(8))
                setTextColor(if (on) Color.WHITE else Color.argb(170, 255, 255, 255))
                background = pill(if (on) Color.argb(150, 57, 200, 255) else Color.argb(60, 4, 7, 20), Color.argb(if (on) 230 else 90, 57, 200, 255))
                setOnClickListener { stage?.easy = isEasy; prefs.edit().putBoolean("easy", isEasy).apply(); diary("mode ${if (isEasy) "Easy (arrows)" else "Normal (no arrows)"}"); showHow() }
            }, LinearLayout.LayoutParams(-2, -2).apply { setMargins(dp(4), 0, dp(4), 0) })
        }
        howCard.addView(modes)
        howCard.addView(button(T("Play", "Jugar")) { howCard.visibility = View.GONE; prefs.edit().putBoolean("how5", true).apply() })
        howCard.visibility = View.VISIBLE
    }

    // ---------------------------------------------------------------- small views
    private fun dp(v: Int) = (v * density).toInt()
    private fun pill(fill: Int, line: Int) = GradientDrawable().apply { cornerRadius = dp(40).toFloat(); setColor(fill); setStroke(dp(1), line) }
    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
        setPadding(dp(26), dp(24), dp(26), dp(22))
        background = GradientDrawable().apply { cornerRadius = dp(24).toFloat(); setColor(Color.argb(205, 6, 10, 26)); setStroke(dp(1), Color.argb(110, 57, 200, 255)) }
        isClickable = true
    }
    private fun text(s: String, sp: Float, c: Int, light: Boolean = false) = TextView(this).apply {
        text = s; setTextColor(c); setTextSize(TypedValue.COMPLEX_UNIT_SP, sp); gravity = Gravity.CENTER
        if (light) typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
    }
    private fun button(s: String, go: () -> Unit) = TextView(this).apply {
        text = s; setTextColor(Color.WHITE); textSize = 17f; gravity = Gravity.CENTER; letterSpacing = 0.06f
        setPadding(dp(40), dp(13), dp(40), dp(13)); background = pill(Color.argb(60, 57, 200, 255), Color.rgb(57, 200, 255))
        setOnClickListener { sfx.play(Sfx.TICK, 1.2f, 0.4f); go() }
    }
}
