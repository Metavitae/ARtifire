package com.metavitae.artifire

import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import android.os.SystemClock
import com.google.ar.core.Anchor
import com.google.ar.core.Config
import com.google.ar.core.Coordinates2d
import com.google.ar.core.Frame
import com.google.ar.core.HitResult
import com.google.ar.core.Plane
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.ConcurrentLinkedQueue
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * ARtifire 0.5.0 (founder, Nov 29 2026: "We need to see the inner wireframe as well... We need to see it in AR";
 * route 1 = the inside always shows, dimmer the deeper it is, each piece its own colour).
 * - 8T (Google AR): point at a table, tap, the tower builds itself there (~30 cm tall). Walk around it.
 * - POCO (no Google AR): the tower stands on its own dark stage; drag empty space to walk around it.
 * Every piece is glowing lines only (no glass), drawn through each other: the far side and the inner core dimmer.
 * Touch a piece: it lights white, arrows show the ways it comes out. Slide the way you choose.
 */
class Stage(private val a: GameActivity, val arOn: Boolean) : GLSurfaceView.Renderer {
    companion object {
        /** 12-01 (founder: "is it scalable like SSGP?"): the tower's height in metres, pinch to change it (SSGP's way) */
        const val SIZE_DEFAULT = 0.30f; const val SIZE_MIN = 0.15f; const val SIZE_MAX = 60f
        const val BUILD_S = 2.6f
    }

    // ---------------------------------------------------------------- input from the UI thread
    private val touches = ConcurrentLinkedQueue<FloatArray>()   // kind (0 down, 1 move, 2 up), x, y
    fun touch(kind: Int, x: Float, y: Float) { touches.add(floatArrayOf(kind.toFloat(), x, y)) }
    @Volatile private var againAsked = false
    /** 12-01 founder: "we don't need the arrows beyond easy mode": Easy shows the ways out, Normal doesn't */
    @Volatile var easy = false
    /** the tower's height in metres (AR); one cube = sizeM / floors */
    @Volatile var sizeM = SIZE_DEFAULT
    private val CELL get() = sizeM / tower.h
    /** the POCO's own stage: pinch walks closer or further */
    @Volatile var orbitZoom = 1f
    fun again() { againAsked = true }

    // ---------------------------------------------------------------- the game
    private var tower = Tower(System.currentTimeMillis())
    enum class Phase { PLACING, BUILD, PLAY, FALLING, OVER }
    @Volatile var phase = if (arOn) Phase.PLACING else Phase.BUILD; private set
    private var phaseT = 0f
    private var roundStart = 0L

    private class Look(val pc: Tower.Piece) {
        val pos = FloatArray(3)            // the piece's middle in tower cells (x, z centred, y up from the table)
        val rot = FloatArray(16).also { Matrix.setIdentityM(it, 0) }
        var alpha = 1f; var visible = false
        var flash = 0f                     // red: it was in the way
        var anim: ((Float) -> Unit)? = null; var animT = 0f; var animDur = 0f; var animDone: (() -> Unit)? = null
        val vel = FloatArray(3); val spinAxis = FloatArray(3); var spin = 0f
        var vbo = 0; var verts = 0; var faceVbo = 0; var faceVerts = 0
        var buildAt = 0f
        var half = FloatArray(3)
    }
    private var looks = ArrayList<Look>()
    private var picked: Look? = null; private var pickedDirs: List<IntArray> = emptyList(); private var pickedAt = 0L
    private var downX = 0f; private var downY = 0f; private var downOn: Look? = null; private var moved = false
    private var orbitYaw = 0.6f; private var orbitPitch = 0.42f; private var lastX = 0f; private var lastY = 0f

    // ---------------------------------------------------------------- picture
    var w = 1; private set
    var h = 1; private set
    private val viewM = FloatArray(16); private val proj = FloatArray(16); private val vp = FloatArray(16)
    private val tableM = FloatArray(16).also { Matrix.setIdentityM(it, 0) }
    private val towerM = FloatArray(16); private val pieceM = FloatArray(16); private val mvp = FloatArray(16); private val mv = FloatArray(16)
    private val tmp = FloatArray(16); private val tmp2 = FloatArray(16); private val inv = FloatArray(16)
    private val v4 = FloatArray(4); private val r4 = FloatArray(4)
    private var lineProg = 0; private var faceProg = 0; private var camProg = 0; private var camTex = 0
    private val loc = HashMap<String, Int>()
    private var lastMs = 0L

    // ---------------------------------------------------------------- Google AR (copied from PONGAR's Stage, not shared)
    private var session: Session? = null
    @Volatile private var geoSet = false
    private val ndc = buf(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f))
    private val uv = buf(FloatArray(8))
    private var anchor: Anchor? = null
    private var faceX = 0f; private var faceZ = 1f
    @Volatile private var tapAt: FloatArray? = null
    private var lostSince = 0L

    fun resumeAr(): Boolean {
        if (!arOn) return true
        if (session == null) {
            try {
                session = Session(a).also { s ->
                    val c = Config(s)
                    c.focusMode = Config.FocusMode.AUTO
                    c.planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
                    c.updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                    c.lightEstimationMode = Config.LightEstimationMode.DISABLED
                    s.configure(c)
                    runCatching {
                        val fl = com.google.ar.core.CameraConfigFilter(s).setTargetFps(java.util.EnumSet.of(com.google.ar.core.CameraConfig.TargetFps.TARGET_FPS_60))
                        val cc = s.getSupportedCameraConfigs(fl).firstOrNull()
                        if (cc != null) { s.cameraConfig = cc; s.configure(c) }
                    }
                }
            } catch (e: Exception) { a.diary("Google AR failed to start: ${e.javaClass.simpleName}"); return false }
            geoSet = false
        }
        return try { session?.resume(); true } catch (e: Exception) { a.diary("Google AR failed to resume: ${e.javaClass.simpleName}"); false }
    }
    fun pauseAr() { runCatching { session?.pause() } }
    fun closeAr() { runCatching { session?.close() }; session = null }

    // ---------------------------------------------------------------- GL setup
    override fun onSurfaceCreated(g: GL10?, c: EGLConfig?) {
        GLES20.glClearColor(0.016f, 0.027f, 0.078f, 1f)
        loc.clear()
        lineProg = program(LINE_VS, LINE_FS); faceProg = program(FACE_VS, FACE_FS)
        if (arOn) {
            val t = IntArray(1); GLES20.glGenTextures(1, t, 0); camTex = t[0]
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, camTex)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            camProg = program("attribute vec2 p; attribute vec2 t; varying vec2 v; void main(){ v=t; gl_Position=vec4(p,0.0,1.0); }",
                "#extension GL_OES_EGL_image_external : require\nprecision mediump float; varying vec2 v; uniform samplerExternalOES s; void main(){ gl_FragColor=vec4(texture2D(s,v).rgb,1.0); }")
        }
        for (l in looks) { l.vbo = 0; l.faceVbo = 0 }   // a new GL context: the bodies are sent again
        ringVbo = 0
        if (!arOn && looks.isEmpty()) newRound()
    }
    override fun onSurfaceChanged(g: GL10?, width: Int, height: Int) { w = width; h = height; GLES20.glViewport(0, 0, w, h); geoSet = false }

    // ---------------------------------------------------------------- one frame
    override fun onDrawFrame(g: GL10?) {
        val now = SystemClock.uptimeMillis()
        val dt = if (lastMs == 0L) 0f else ((now - lastMs) / 1000f).coerceIn(0f, 0.05f)
        lastMs = now
        GLES20.glDepthMask(true)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        if (againAsked) { againAsked = false; newRound() }

        val show = try { if (arOn) arFrame(now) else orbitFrame() } catch (e: Exception) { a.diary("frame error: ${e.javaClass.simpleName} ${e.message}"); false }
        if (!show) { drainTouches(); a.countAt(null, 0); return }
        if (phase == Phase.PLACING) { drawPlacing(now); drainTouches(); a.countAt(null, 0); return }

        step(dt, now)
        handleTouches(now)
        computeTowerM()
        drawRing()
        drawTower(now)
        // the count floats above the tower
        val top = toScreenTower(0f, tower.h + 1.6f, 0f)
        a.countAt(if (phase == Phase.PLAY || phase == Phase.FALLING || phase == Phase.OVER) top else null, tower.pulled)
    }
    private fun drainTouches() { while (true) { val t = touches.poll() ?: break; if (t[0] == 2f) tapAt = floatArrayOf(t[1], t[2]) } }

    // ---------------------------------------------------------------- rounds
    private fun newRound() {
        for (l in looks) freeLook(l)
        tower = Tower(System.currentTimeMillis())
        looks = ArrayList(tower.pieces.map { pc ->
            Look(pc).also { l ->
                val mn = IntArray(3) { k -> pc.cells.minOf { it[k] } }; val mx = IntArray(3) { k -> pc.cells.maxOf { it[k] } }
                l.half = FloatArray(3) { k -> (mx[k] - mn[k] + 1) / 2f }
                homeOf(l, l.pos)
                l.buildAt = pc.lowest / tower.h.toFloat() * (BUILD_S - 0.6f) + (pc.id % 3) * 0.05f
            }
        })
        picked = null; downOn = null
        phase = if (arOn && anchor == null) Phase.PLACING else Phase.BUILD
        phaseT = 0f
        a.onRound()
        a.diary("new tower: ${tower.pieces.size} pieces, ${tower.h} floors" + (if (tower.pieces.count { it.inner } > 0) " (${tower.pieces.count { it.inner }} all inside)" else ""))
    }
    /** a piece's resting middle, in tower cells (x, z centred on the table) */
    private fun homeOf(l: Look, out: FloatArray) {
        val pc = l.pc
        for (k in 0..2) {
            val mn = pc.cells.minOf { it[k] }; val mx = pc.cells.maxOf { it[k] }
            out[k] = (mn + mx + 1) / 2f - (if (k == 1) 0f else tower.w / 2f) + pc.push[k]
        }
    }

    private fun step(dt: Float, now: Long) {
        phaseT += dt
        when (phase) {
            Phase.BUILD -> {
                // the opening is the tower itself: pieces fall into place, floor by floor
                var landed = 0
                for (l in looks) {
                    val k = ((phaseT - l.buildAt) / 0.45f).coerceIn(0f, 1f)
                    l.visible = phaseT >= l.buildAt
                    homeOf(l, l.pos); l.pos[1] += (1f - k * k) * 8f
                    l.alpha = k
                    if (k >= 1f) landed++
                    if (k >= 1f && l.animT == 0f) { l.animT = -1f; a.sound(Sfx.TICK, 0.8f + 0.5f * l.pc.lowest / tower.h, 0.25f) }
                }
                if (landed == looks.size) {
                    for (l in looks) { l.animT = 0f; l.alpha = 1f; homeOf(l, l.pos) }
                    phase = Phase.PLAY; roundStart = now; a.sound(Sfx.BOOM, 1f, 0.6f); a.onPlay()
                    a.diary("tower built · play")
                }
            }
            Phase.FALLING -> {
                val gr = 60f
                for (l in looks) if (!l.pc.out) {
                    l.vel[1] -= gr * dt
                    for (k in 0..2) l.pos[k] += l.vel[k] * dt
                    val floor = l.half[1] * 0.6f
                    if (l.pos[1] < floor) { l.pos[1] = floor; l.vel[1] = -l.vel[1] * 0.25f; l.vel[0] *= 0.7f; l.vel[2] *= 0.7f; l.spin *= 0.6f }
                    if (l.spin > 0.01f) {
                        Matrix.setRotateM(tmp, 0, Math.toDegrees((l.spin * dt).toDouble()).toFloat(), l.spinAxis[0], l.spinAxis[1], l.spinAxis[2])
                        Matrix.multiplyMM(tmp2, 0, tmp, 0, l.rot, 0); System.arraycopy(tmp2, 0, l.rot, 0, 16)
                    }
                }
                if (phaseT > 2.4f) over(true)
            }
            else -> {}
        }
        for (l in looks) {
            if (l.flash > 0f) l.flash = max(0f, l.flash - dt)
            val an = l.anim ?: continue
            l.animT += dt; val k = (l.animT / l.animDur).coerceIn(0f, 1f)
            an(k)
            if (k >= 1f) { l.anim = null; l.animT = 0f; l.animDone?.invoke(); l.animDone = null }
        }
        if (picked != null && downOn == null && now - pickedAt > 2500) picked = null
    }

    private fun over(fell: Boolean) {
        if (phase == Phase.OVER) return
        phase = Phase.OVER
        val secs = (SystemClock.uptimeMillis() - roundStart) / 1000
        a.diary("round over: " + (if (fell) "it fell" else "every piece out") + " · pulled ${tower.pulled} · stuck ${tower.wrong} times · wobble %.1f of %.0f · %d s".format(tower.wobble, Tower.MAX_WOBBLE, secs))
        a.onOver(fell, tower.pulled)
    }

    private fun collapse() {
        phase = Phase.FALLING; phaseT = 0f; picked = null; downOn = null
        a.sound(Sfx.BOOM, 0.6f, 1f); a.buzz(220)
        a.diary("the tower is falling (wobble %.1f)".format(tower.wobble))
        val lx = cos(tower.leanDir); val lz = sin(tower.leanDir)
        for (l in looks) if (!l.pc.out) {
            // where it stands in the leaning tower right now, then it flies off that way, faster the higher it was
            val lean = leanDeg()
            val ang = Math.toRadians(lean.toDouble()).toFloat()
            l.pos[0] += lx * l.pos[1] * ang; l.pos[2] += lz * l.pos[1] * ang
            val v = 1.2f + l.pos[1] * 0.55f
            l.vel[0] = lx * v + (Math.random().toFloat() - 0.5f) * 2f; l.vel[1] = 1f + Math.random().toFloat() * 2f; l.vel[2] = lz * v + (Math.random().toFloat() - 0.5f) * 2f
            l.spinAxis[0] = -lz; l.spinAxis[1] = (Math.random().toFloat() - 0.5f) * 0.6f; l.spinAxis[2] = lx
            val n = sqrt(l.spinAxis[0] * l.spinAxis[0] + l.spinAxis[1] * l.spinAxis[1] + l.spinAxis[2] * l.spinAxis[2]); for (k in 0..2) l.spinAxis[k] /= n
            l.spin = 2f + Math.random().toFloat() * 4f
        }
    }

    // ---------------------------------------------------------------- moves
    private fun handleTouches(now: Long) {
        while (true) {
            val t = touches.poll() ?: break
            val kind = t[0].toInt(); val x = t[1]; val y = t[2]
            if (kind == 3) { downOn = null; continue }   // a second finger: a pinch, not a pull
            if (phase != Phase.PLAY) { if (!arOn) orbitTouch(kind, x, y); continue }
            when (kind) {
                0 -> {
                    downX = x; downY = y; lastX = x; lastY = y; moved = false
                    downOn = pick(x, y)
                    val p = downOn
                    if (p != null) {
                        picked = p; pickedAt = now; pickedDirs = tower.freeDirs(p.pc)
                        a.sound(Sfx.TICK, 1.4f, 0.25f); a.buzz(8)
                    }
                }
                1 -> {
                    val p = downOn
                    if (p == null) { if (!arOn) orbitTouch(1, x, y); continue }
                    if (!moved && hypot(x - downX, y - downY) > 26f * a.density / 2.6f) {
                        moved = true
                        val d = dirFromSwipe(p, x - downX, y - downY)
                        if (d != null) move(p, d)
                    }
                }
                2 -> { if (downOn != null) pickedAt = now; downOn = null }
            }
        }
    }
    private fun orbitTouch(kind: Int, x: Float, y: Float) {
        if (kind == 0) { lastX = x; lastY = y }
        if (kind == 1) {
            orbitYaw -= (x - lastX) / w * 4f
            orbitPitch = (orbitPitch + (y - lastY) / h * 2.5f).coerceIn(0.05f, 1.2f)
            lastX = x; lastY = y
        }
    }

    private fun move(l: Look, d: IntArray) {
        val pc = l.pc
        val res = tower.tryMove(pc, d)
        val dn = dirName(d)
        if (res.ok) {
            a.sound(Sfx.SLIDE, 0.7f, 0.55f); a.buzz(12)
            val start = l.pos.clone()
            l.anim = { k -> for (i in 0..2) l.pos[i] = start[i] + d[i] * 6f * k * k; l.alpha = 1f - k }
            l.animDur = 0.55f; l.animDone = { l.visible = false }
            if (picked === l) picked = null
            for (o in res.drops) { val ol = looks[o.id]; val from = ol.pos.clone(); val to = FloatArray(3); homeOf(ol, to); o.dropped = 0
                ol.anim = { k -> for (i in 0..2) ol.pos[i] = from[i] + (to[i] - from[i]) * k * k }; ol.animDur = 0.25f }
            if (res.drops.isNotEmpty()) a.sound(Sfx.BOOM, 1.6f, 0.35f)
            a.diary("pulled ${pc.name} #${pc.id} $dn · ${tower.pulled} out" + (if (res.drops.isNotEmpty()) " · ${res.drops.size} dropped" else "") + " · wobble %.1f".format(tower.wobble))
            a.onPulled(tower.pulled)
            if (tower.left == 0) { a.diary("every piece out!"); over(false); return }
        } else {
            a.sound(Sfx.ZAP, 1f, 0.9f); a.buzz(45)
            for (b in res.blockers) { val ol = looks[b]; ol.flash = 0.6f; homeOf(ol, ol.pos) }
            val start = l.pos.clone()
            l.anim = { k -> val s = 0.22f * sin(k * Math.PI.toFloat()); for (i in 0..2) l.pos[i] = start[i] + d[i] * s }
            l.animDur = 0.32f; l.animDone = { homeOf(l, l.pos) }
            a.diary("stuck: ${pc.name} #${pc.id} $dn · ${res.blockers.size} in the way · wobble %.1f".format(tower.wobble))
            a.onStuck()
        }
        if (tower.fell && phase == Phase.PLAY) collapse()
    }
    private fun dirName(d: IntArray) = when { d[1] == 1 -> "up"; d[0] != 0 -> if (d[0] > 0) "+x" else "-x"; else -> if (d[2] > 0) "+z" else "-z" }

    /** which way did the finger go? The tower direction whose picture on screen points the same way. */
    private fun dirFromSwipe(l: Look, dx: Float, dy: Float): IntArray? {
        val len = hypot(dx, dy); val ux = dx / len; val uy = dy / len
        val s0 = toScreenTower(l.pos[0], l.pos[1], l.pos[2]) ?: return null
        var best: IntArray? = null; var bs = -2f
        for (d in Tower.DIRS) {
            val s1 = toScreenTower(l.pos[0] + d[0], l.pos[1] + d[1], l.pos[2] + d[2]) ?: continue
            val sx = s1[0] - s0[0]; val sy = s1[1] - s0[1]; val sl = hypot(sx, sy)
            if (sl < 14f) continue
            val sc = (sx * ux + sy * uy) / sl
            if (sc > bs) { bs = sc; best = d }
        }
        return if (bs > 0.45f) best else null
    }

    /** the nearest piece under the finger: a ray through the tower's cells */
    private fun pick(sx: Float, sy: Float): Look? {
        Matrix.multiplyMM(tmp, 0, vp, 0, towerM, 0)
        if (!Matrix.invertM(inv, 0, tmp, 0)) return null
        val nx = 2f * sx / w - 1f; val ny = 1f - 2f * sy / h
        val o = un(nx, ny, -1f) ?: return null; val f = un(nx, ny, 1f) ?: return null
        val d = floatArrayOf(f[0] - o[0], f[1] - o[1], f[2] - o[2])
        var best: Look? = null; var bt = Float.MAX_VALUE
        val hw = tower.w / 2f
        for (l in looks) {
            if (l.pc.out || !l.visible) continue
            for (c in l.pc.cells) {
                val mn = floatArrayOf(c[0] - hw + l.pc.push[0], c[1].toFloat() + l.pc.push[1], c[2] - hw + l.pc.push[2])
                val t = slab(o, d, mn) ?: continue
                if (t < bt) { bt = t; best = l }
            }
        }
        return best
    }
    private fun slab(o: FloatArray, d: FloatArray, mn: FloatArray): Float? {
        var t0 = -1e9f; var t1 = 1e9f
        for (k in 0..2) {
            if (abs(d[k]) < 1e-9f) { if (o[k] < mn[k] || o[k] > mn[k] + 1f) return null; continue }
            var a0 = (mn[k] - o[k]) / d[k]; var a1 = (mn[k] + 1f - o[k]) / d[k]
            if (a0 > a1) { val s = a0; a0 = a1; a1 = s }
            t0 = max(t0, a0); t1 = min(t1, a1)
            if (t0 > t1) return null
        }
        return if (t1 < 0f) null else t0
    }
    private fun un(x: Float, y: Float, z: Float): FloatArray? {
        v4[0] = x; v4[1] = y; v4[2] = z; v4[3] = 1f
        Matrix.multiplyMV(r4, 0, inv, 0, v4, 0)
        if (abs(r4[3]) < 1e-9f) return null
        return floatArrayOf(r4[0] / r4[3], r4[1] / r4[3], r4[2] / r4[3])
    }

    // ---------------------------------------------------------------- where things are
    /** the lean grows with the wobble: standing still, never trembling (founder 0.2.0: "must NOT shake at all") */
    private fun leanDeg() = 7f * (tower.wobble / Tower.MAX_WOBBLE).coerceIn(0f, 1f).pow(1.4f)
    private fun computeTowerM() {
        System.arraycopy(tableM, 0, towerM, 0, 16)
        Matrix.scaleM(towerM, 0, CELL, CELL, CELL)
        if (phase != Phase.FALLING && phase != Phase.OVER) {
            val lx = cos(tower.leanDir); val lz = sin(tower.leanDir)
            Matrix.rotateM(towerM, 0, leanDeg(), lz, 0f, -lx)
        } else if (phase == Phase.OVER && !tower.fell) {
            val lx = cos(tower.leanDir); val lz = sin(tower.leanDir); Matrix.rotateM(towerM, 0, leanDeg(), lz, 0f, -lx)
        }
    }
    private fun toScreenTower(x: Float, y: Float, z: Float): FloatArray? {
        Matrix.multiplyMM(tmp, 0, vp, 0, towerM, 0)
        v4[0] = x; v4[1] = y; v4[2] = z; v4[3] = 1f
        Matrix.multiplyMV(r4, 0, tmp, 0, v4, 0)
        if (r4[3] <= 0.01f) return null
        return floatArrayOf((r4[0] / r4[3] + 1f) / 2f * w, (1f - r4[1] / r4[3]) / 2f * h)
    }

    // ---------------------------------------------------------------- the POCO: its own stage, drag to walk around
    private fun orbitFrame(): Boolean {
        Matrix.perspectiveM(proj, 0, 48f, w / h.toFloat(), 0.02f, 20f)
        val r = 0.95f / orbitZoom; val ty = tower.h * CELL * 0.45f
        val ex = r * cos(orbitPitch) * sin(orbitYaw); val ey = ty + r * sin(orbitPitch); val ez = r * cos(orbitPitch) * cos(orbitYaw)
        Matrix.setLookAtM(viewM, 0, ex, ey, ez, 0f, ty, 0f, 0f, 1f, 0f)
        Matrix.multiplyMM(vp, 0, proj, 0, viewM, 0)
        Matrix.setIdentityM(tableM, 0)
        return true
    }

    // ---------------------------------------------------------------- the 8T: Google AR
    private fun arFrame(now: Long): Boolean {
        val s = session ?: return false
        if (!geoSet) { @Suppress("DEPRECATION") s.setDisplayGeometry(a.windowManager.defaultDisplay.rotation, w, h); geoSet = true }
        s.setCameraTextureName(camTex)
        val f = s.update()
        if (f.hasDisplayGeometryChanged()) { ndc.position(0); uv.position(0); f.transformCoordinates2d(Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES, ndc, Coordinates2d.TEXTURE_NORMALIZED, uv) }
        if (f.timestamp != 0L) drawCamera()
        val cam = f.camera
        val tracking = cam.trackingState == TrackingState.TRACKING
        if (tracking) { cam.getViewMatrix(viewM, 0); cam.getProjectionMatrix(proj, 0, 0.03f, 200f); Matrix.multiplyMM(vp, 0, proj, 0, viewM, 0) }

        if (phase == Phase.PLACING) {
            if (!tracking) { a.hint(GameActivity.H_SEARCH); return false }
            val t = tapAt; tapAt = null
            if (t != null) {
                val hit = planeHit(f, t[0], t[1]) ?: planeHit(f, t[0], t[1], false)
                if (hit != null && pin(hit, cam)) {
                    a.diary("tower put on the table (Google AR)")
                    newRound(); return true
                }
                a.sound(Sfx.TICK, 0.6f, 0.3f)
            }
            val hit = planeHit(f, w / 2f, h * 0.55f) ?: planeHit(f, w / 2f, h * 0.55f, false)
            if (hit == null) { a.hint(GameActivity.H_SEARCH); return false }
            val p = hit.hitPose; val c = cam.pose
            face(c.tx() - p.tx(), c.tz() - p.tz()); setTable(p.tx(), p.ty(), p.tz())
            a.hint(GameActivity.H_TAP); return true
        }
        tapAt = null
        val an = anchor
        if (!tracking || an == null || an.trackingState != TrackingState.TRACKING) {
            if (lostSince == 0L) { lostSince = now; a.diary("Google AR: table lost (camera ${cam.trackingState}" + (if (!tracking) ", ${cam.trackingFailureReason}" else "") + ")") }
            if (now - lostSince > 1500) a.hint(GameActivity.H_LOST)
            return lostSince != 0L && now - lostSince < 1500 && an != null
        }
        if (lostSince != 0L) { a.diary("Google AR: table back after %.1f s".format((now - lostSince) / 1000f)); lostSince = 0L }
        a.hint(GameActivity.H_NONE)
        val p = an.pose; steady(p.tx(), p.ty(), p.tz())
        return true
    }
    private fun planeHit(frame: Frame, x: Float, y: Float, inside: Boolean = true): HitResult? = frame.hitTest(x, y).firstOrNull { r ->
        val tr = r.trackable
        tr is Plane && tr.type == Plane.Type.HORIZONTAL_UPWARD_FACING && tr.trackingState == TrackingState.TRACKING && (!inside || tr.isPoseInPolygon(r.hitPose))
    }
    private fun pin(hit: HitResult, cam: com.google.ar.core.Camera): Boolean {
        val made = runCatching { session?.createAnchor(hit.hitPose) }.getOrNull() ?: return false
        anchor?.detach(); anchor = made
        val p = made.pose; val c = cam.pose
        face(c.tx() - p.tx(), c.tz() - p.tz()); setTable(p.tx(), p.ty(), p.tz()); smoothOk = false
        return true
    }
    /** Google AR nudges its anchor a few millimetres every frame: glide toward it instead of shaking (PONGAR 0.3.0) */
    private var smX = 0f; private var smY = 0f; private var smZ = 0f; private var smoothOk = false
    private fun steady(x: Float, y: Float, z: Float) {
        val dx = x - smX; val dy = y - smY; val dz = z - smZ
        if (!smoothOk || sqrt(dx * dx + dy * dy + dz * dz) > 0.04f) { smX = x; smY = y; smZ = z; smoothOk = true }
        else { val k = 0.18f; smX += dx * k; smY += dy * k; smZ += dz * k }
        setTable(smX, smY, smZ)
    }
    private fun face(dx: Float, dz: Float) { val l = sqrt(dx * dx + dz * dz); if (l < 1e-4f) return; faceX = dx / l; faceZ = dz / l }
    private fun setTable(x: Float, y: Float, z: Float) {
        java.util.Arrays.fill(tableM, 0f)
        tableM[0] = faceZ; tableM[2] = -faceX; tableM[5] = 1f; tableM[8] = faceX; tableM[10] = faceZ
        tableM[12] = x; tableM[13] = y; tableM[14] = z; tableM[15] = 1f
    }
    private fun drawCamera() {
        GLES20.glDisable(GLES20.GL_BLEND); GLES20.glDisable(GLES20.GL_DEPTH_TEST); GLES20.glDepthMask(false)
        GLES20.glUseProgram(camProg)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0); GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, camTex)
        GLES20.glUniform1i(GLES20.glGetUniformLocation(camProg, "s"), 0)
        val ap = GLES20.glGetAttribLocation(camProg, "p"); val at = GLES20.glGetAttribLocation(camProg, "t")
        ndc.position(0); uv.position(0)
        GLES20.glVertexAttribPointer(ap, 2, GLES20.GL_FLOAT, false, 0, ndc); GLES20.glEnableVertexAttribArray(ap)
        GLES20.glVertexAttribPointer(at, 2, GLES20.GL_FLOAT, false, 0, uv); GLES20.glEnableVertexAttribArray(at)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glDisableVertexAttribArray(ap); GLES20.glDisableVertexAttribArray(at)
    }

    // ---------------------------------------------------------------- drawing
    private fun u(p: Int, n: String) = loc.getOrPut("$p/$n") { GLES20.glGetUniformLocation(p, n) }

    /** placing: a breathing ring where the tower will stand */
    private fun drawPlacing(now: Long) {
        System.arraycopy(tableM, 0, towerM, 0, 16); Matrix.scaleM(towerM, 0, CELL, CELL, CELL)
        drawRing(0.55f + 0.35f * sin(now / 300f))
    }
    private var ringVbo = 0; private var ringVerts = 0
    private fun drawRing(alpha: Float = 0.5f) {
        if (ringVbo == 0) {
            val segs = ArrayList<FloatArray>(); val r = tower.w * 0.85f; val n = 64
            for (i in 0 until n) { val a0 = i * 6.2832f / n; val a1 = (i + 1) * 6.2832f / n; segs.add(floatArrayOf(r * cos(a0), 0f, r * sin(a0), r * cos(a1), 0f, r * sin(a1))) }
            for (i in 0 until 12) { val a0 = i * 6.2832f / 12; segs.add(floatArrayOf(r * 0.9f * cos(a0), 0f, r * 0.9f * sin(a0), r * 1.02f * cos(a0), 0f, r * 1.02f * sin(a0))) }
            val v = ribbons(segs); ringVbo = upload(v); ringVerts = v.size / 8
        }
        beginLines()
        Matrix.multiplyMM(mvp, 0, vp, 0, towerM, 0); Matrix.multiplyMM(mv, 0, viewM, 0, towerM, 0)
        lines(ringVbo, ringVerts, heatColour(Palette.PIECES[0]), alpha * 0.6f, 1.3f, 0f)
        endLines()
    }

    private fun drawTower(now: Long) {
        // the tower's middle in the camera's view (for "the far side is dimmer")
        Matrix.multiplyMM(mv, 0, viewM, 0, towerM, 0)
        v4[0] = 0f; v4[1] = tower.h / 2f; v4[2] = 0f; v4[3] = 1f; Matrix.multiplyMV(r4, 0, mv, 0, v4, 0)
        val ctrZ = r4[2]; val radius = tower.w * 0.75f * CELL
        val pk = picked
        beginLines()
        GLES20.glUniform1f(u(lineProg, "uCtrZ"), ctrZ); GLES20.glUniform1f(u(lineProg, "uR"), radius)
        for (l in looks) {
            if (!l.visible || l.alpha <= 0.01f) continue
            if (l.vbo == 0) buildLook(l)
            pieceMatrix(l)
            val col = when { l.flash > 0f -> Palette.HOT; l === pk -> Palette.PICKED; else -> heatColour(Palette.PIECES[l.pc.colour]) }
            // the inside shows (founder route 1), dimmer than the outside; a touched piece and its blockers stand out
            val base = when { l === pk || l.flash > 0f -> 1f; pk != null -> 0.45f; l.pc.inner -> 0.6f; else -> 1f } * l.alpha
            lines(l.vbo, l.verts, col, base, 1f, if (l === pk || l.flash > 0f) 0f else 1f)
        }
        // arrows: the ways the touched piece comes out
        if (easy && pk != null && phase == Phase.PLAY && !pk.pc.out) {
            val segs = ArrayList<FloatArray>()
            for (d in pickedDirs) {
                val e = pk.half; val reach = abs(d[0]) * e[0] + abs(d[1]) * e[1] + abs(d[2]) * e[2]
                val a0 = reach + 0.3f; val a1 = reach + 1.6f
                val s0 = floatArrayOf(d[0] * a0, d[1] * a0, d[2] * a0); val s1 = floatArrayOf(d[0] * a1, d[1] * a1, d[2] * a1)
                segs.add(s0 + s1)
                // the head: two short strokes back from the tip
                val side = if (d[1] != 0) floatArrayOf(1f, 0f, 0f) else floatArrayOf(0f, 1f, 0f)
                for (sg in floatArrayOf(-1f, 1f)) segs.add(s1 + floatArrayOf(s1[0] - d[0] * 0.45f + side[0] * 0.35f * sg, s1[1] - d[1] * 0.45f + side[1] * 0.35f * sg, s1[2] - d[2] * 0.45f + side[2] * 0.35f * sg))
            }
            if (segs.isNotEmpty()) {
                val v = ribbons(segs); val b = upload(v)
                pieceMatrix(pk, identityRot = true)
                lines(b, v.size / 8, Palette.PICKED, 0.6f + 0.4f * sin(now / 140f).coerceAtLeast(0f), 1.4f, 0f)
                GLES20.glDeleteBuffers(1, intArrayOf(b), 0)
            }
        }
        endLines()
        // the touched piece gets a faint body so its shape reads at once
        if (pk != null && !pk.pc.out) {
            pieceMatrix(pk)
            GLES20.glUseProgram(faceProg)
            GLES20.glEnable(GLES20.GL_BLEND); GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE); GLES20.glDisable(GLES20.GL_DEPTH_TEST)
            GLES20.glUniformMatrix4fv(u(faceProg, "uMVP"), 1, false, mvp, 0)
            GLES20.glUniform4f(u(faceProg, "uC"), 0.10f, 0.12f, 0.16f, 1f)
            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, pk.faceVbo)
            val ap = GLES20.glGetAttribLocation(faceProg, "p")
            GLES20.glVertexAttribPointer(ap, 3, GLES20.GL_FLOAT, false, 12, 0); GLES20.glEnableVertexAttribArray(ap)
            GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, pk.faceVerts)
            GLES20.glDisableVertexAttribArray(ap); GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        }
    }
    /** the wires warm as the tower leans: their own colour, then orange, then red */
    private fun heatColour(c: Int): Int {
        val k = (tower.wobble / Tower.MAX_WOBBLE).coerceIn(0f, 1f)
        val warm = ((k - 0.35f) / 0.4f).coerceIn(0f, 1f); val hot = ((k - 0.75f) / 0.25f).coerceIn(0f, 1f)
        return mix(mix(c, Palette.WARM, warm * 0.85f), Palette.HOT, hot * 0.9f)
    }
    private fun mix(a: Int, b: Int, k: Float): Int {
        fun ch(s: Int) = (((a shr s) and 255) * (1 - k) + ((b shr s) and 255) * k).toInt().coerceIn(0, 255)
        return (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
    }
    private fun pieceMatrix(l: Look, identityRot: Boolean = false) {
        System.arraycopy(towerM, 0, pieceM, 0, 16)
        Matrix.translateM(pieceM, 0, l.pos[0], l.pos[1], l.pos[2])
        if (!identityRot) { Matrix.multiplyMM(tmp, 0, pieceM, 0, l.rot, 0); System.arraycopy(tmp, 0, pieceM, 0, 16) }
        Matrix.multiplyMM(mvp, 0, vp, 0, pieceM, 0); Matrix.multiplyMM(mv, 0, viewM, 0, pieceM, 0)
    }

    private fun beginLines() {
        GLES20.glUseProgram(lineProg)
        GLES20.glDisable(GLES20.GL_DEPTH_TEST); GLES20.glDepthMask(false); GLES20.glDisable(GLES20.GL_CULL_FACE)
        GLES20.glEnable(GLES20.GL_BLEND); GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE)   // light adds up: the inside glows through
        GLES20.glUniform2f(u(lineProg, "uRes"), w / 2f, h / 2f)
    }
    private fun endLines() { GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0); GLES20.glDisable(GLES20.GL_BLEND); GLES20.glDepthMask(true) }

    /** one set of ribbons twice: a wide soft glow, then the bright core line */
    private fun lines(vbo: Int, verts: Int, rgb: Int, alpha: Float, widthK: Float, depthFade: Float) {
        GLES20.glUniformMatrix4fv(u(lineProg, "uMVP"), 1, false, mvp, 0)
        GLES20.glUniformMatrix4fv(u(lineProg, "uMV"), 1, false, mv, 0)
        GLES20.glUniform1f(u(lineProg, "uDepthFade"), depthFade)
        GLES20.glUniform3f(u(lineProg, "uC"), ((rgb shr 16) and 255) / 255f, ((rgb shr 8) and 255) / 255f, (rgb and 255) / 255f)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vbo)
        val aa = GLES20.glGetAttribLocation(lineProg, "a"); val ab = GLES20.glGetAttribLocation(lineProg, "b"); val asd = GLES20.glGetAttribLocation(lineProg, "s")
        GLES20.glVertexAttribPointer(aa, 3, GLES20.GL_FLOAT, false, 32, 0); GLES20.glEnableVertexAttribArray(aa)
        GLES20.glVertexAttribPointer(ab, 3, GLES20.GL_FLOAT, false, 32, 12); GLES20.glEnableVertexAttribArray(ab)
        GLES20.glVertexAttribPointer(asd, 2, GLES20.GL_FLOAT, false, 32, 24); GLES20.glEnableVertexAttribArray(asd)
        val dp = a.density
        GLES20.glUniform1f(u(lineProg, "uW"), 7f * dp * widthK); GLES20.glUniform1f(u(lineProg, "uA"), alpha * 0.16f); GLES20.glUniform1f(u(lineProg, "uSoft"), 1f)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, verts)
        GLES20.glUniform1f(u(lineProg, "uW"), 1.9f * dp * widthK); GLES20.glUniform1f(u(lineProg, "uA"), alpha); GLES20.glUniform1f(u(lineProg, "uSoft"), 0f)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, verts)
        GLES20.glDisableVertexAttribArray(aa); GLES20.glDisableVertexAttribArray(ab); GLES20.glDisableVertexAttribArray(asd)
    }

    /** a piece's outline: the cube edges where its surface turns (not the seams between its own cubes) + its outer faces */
    private fun buildLook(l: Look) {
        val pc = l.pc
        val mn = IntArray(3) { k -> pc.cells.minOf { it[k] } }
        val own = pc.cells.map { Triple(it[0] - mn[0], it[1] - mn[1], it[2] - mn[2]) }.toHashSet()
        val has = { x: Int, y: Int, z: Int -> Triple(x, y, z) in own }
        val segs = ArrayList<FloatArray>(); val seen = HashSet<String>()
        val c = l.half
        for ((cx, cy, cz) in own) for (axis in 0..2) for (o1 in 0..1) for (o2 in 0..1) {
            // the edge along [axis] at the corner (o1, o2) of this cube's other two axes
            val p = intArrayOf(cx, cy, cz); val ax1 = (axis + 1) % 3; val ax2 = (axis + 2) % 3
            p[ax1] += o1; p[ax2] += o2
            val key = "${p[0]},${p[1]},${p[2]},$axis"; if (!seen.add(key)) continue
            // the four cubes around this edge
            var n = 0; val inn = BooleanArray(4)
            for (i in 0..3) {
                val q = intArrayOf(p[0], p[1], p[2]); q[axis] = p[axis]
                q[ax1] = p[ax1] - (i and 1); q[ax2] = p[ax2] - ((i shr 1) and 1)
                inn[i] = has(q[0], q[1], q[2]); if (inn[i]) n++
            }
            val diagonal = n == 2 && inn[0] == inn[3]
            if (n == 1 || n == 3 || diagonal) {
                val e = IntArray(3); e[axis] = 1
                segs.add(floatArrayOf(p[0] - c[0], p[1] - c[1], p[2] - c[2], p[0] + e[0] - c[0], p[1] + e[1] - c[1], p[2] + e[2] - c[2]))
            }
        }
        val v = ribbons(segs); l.vbo = upload(v); l.verts = v.size / 8
        // outer faces (for the touched piece's faint body)
        val f = ArrayList<Float>()
        val dirs = arrayOf(intArrayOf(1,0,0), intArrayOf(-1,0,0), intArrayOf(0,1,0), intArrayOf(0,-1,0), intArrayOf(0,0,1), intArrayOf(0,0,-1))
        for ((cx, cy, cz) in own) for (d in dirs) {
            if (has(cx + d[0], cy + d[1], cz + d[2])) continue
            val ax = d.indexOfFirst { it != 0 }; val a1 = (ax + 1) % 3; val a2 = (ax + 2) % 3
            val base = floatArrayOf(cx - c[0], cy - c[1], cz - c[2]); if (d[ax] > 0) base[ax] += 1f
            val q = Array(4) { i -> base.clone().also { it[a1] += (i and 1).toFloat(); it[a2] += ((i shr 1) and 1).toFloat() } }
            for (i in intArrayOf(0, 1, 3, 0, 3, 2)) for (k in 0..2) f.add(q[i][k])
        }
        l.faceVbo = upload(f.toFloatArray()); l.faceVerts = f.size / 3
    }
    private fun freeLook(l: Look) { if (l.vbo != 0) GLES20.glDeleteBuffers(2, intArrayOf(l.vbo, l.faceVbo), 0); l.vbo = 0 }

    /** each segment (x0 y0 z0 x1 y1 z1) becomes 2 triangles: a, b, (along, side) per corner */
    private fun ribbons(segs: List<FloatArray>): FloatArray {
        val out = FloatArray(segs.size * 6 * 8); var i = 0
        val corners = arrayOf(floatArrayOf(0f, -1f), floatArrayOf(1f, -1f), floatArrayOf(1f, 1f), floatArrayOf(0f, -1f), floatArrayOf(1f, 1f), floatArrayOf(0f, 1f))
        for (s in segs) for (cn in corners) { for (k in 0..5) out[i++] = s[k]; out[i++] = cn[0]; out[i++] = cn[1] }
        return out
    }
    private fun upload(v: FloatArray): Int {
        val b = IntArray(1); GLES20.glGenBuffers(1, b, 0)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, b[0])
        GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, v.size * 4, buf(v), GLES20.GL_STATIC_DRAW)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        return b[0]
    }
    private fun buf(f: FloatArray): FloatBuffer = ByteBuffer.allocateDirect(max(4, f.size * 4)).order(ByteOrder.nativeOrder()).asFloatBuffer().apply { put(f); position(0) }
    private fun program(vs: String, fs: String): Int {
        fun sh(type: Int, src: String) = GLES20.glCreateShader(type).also {
            GLES20.glShaderSource(it, src); GLES20.glCompileShader(it)
            val ok = IntArray(1); GLES20.glGetShaderiv(it, GLES20.GL_COMPILE_STATUS, ok, 0)
            if (ok[0] == 0) a.diary("shader error: " + GLES20.glGetShaderInfoLog(it))
        }
        return GLES20.glCreateProgram().also { p -> GLES20.glAttachShader(p, sh(GLES20.GL_VERTEX_SHADER, vs)); GLES20.glAttachShader(p, sh(GLES20.GL_FRAGMENT_SHADER, fs)); GLES20.glLinkProgram(p) }
    }

    private val LINE_VS = """
        attribute vec3 a; attribute vec3 b; attribute vec2 s;
        uniform mat4 uMVP; uniform mat4 uMV; uniform vec2 uRes; uniform float uW; uniform float uCtrZ; uniform float uR; uniform float uDepthFade;
        varying float vFade; varying float vSide;
        void main(){
          vec3 P = mix(a, b, s.x);
          vec4 ca = uMVP * vec4(a, 1.0); vec4 cb = uMVP * vec4(b, 1.0); vec4 cp = uMVP * vec4(P, 1.0);
          vec2 sa = ca.xy / max(ca.w, 0.0001) * uRes; vec2 sb = cb.xy / max(cb.w, 0.0001) * uRes;
          vec2 d = sb - sa; float l = length(d); d = l > 0.0001 ? d / l : vec2(1.0, 0.0);
          vec2 n = vec2(-d.y, d.x);
          vec2 off = (n * s.y + d * (s.x * 2.0 - 1.0)) * (uW * 0.5) / uRes;
          cp.xy += off * cp.w;
          gl_Position = cp;
          // the far side of the tower and its core are dimmer: you read the near lines first, the inside behind them
          float vz = (uMV * vec4(P, 1.0)).z;
          float back = clamp((uCtrZ - vz) / uR, -1.0, 1.0) * 0.5 + 0.5;
          vFade = mix(1.0, mix(1.0, 0.28, back), uDepthFade);
          vSide = s.y;
        }"""
    private val LINE_FS = """
        precision mediump float;
        uniform vec3 uC; uniform float uA; uniform float uSoft;
        varying float vFade; varying float vSide;
        void main(){
          float e = 1.0 - abs(vSide);
          float k = uSoft > 0.5 ? e * e : smoothstep(0.0, 0.45, e);
          gl_FragColor = vec4(uC * uA * vFade * k, 1.0);
        }"""
    private val FACE_VS = "attribute vec3 p; uniform mat4 uMVP; void main(){ gl_Position = uMVP * vec4(p, 1.0); }"
    private val FACE_FS = "precision mediump float; uniform vec4 uC; void main(){ gl_FragColor = uC; }"
}
