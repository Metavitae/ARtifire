package com.metavitae.artifire

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import java.io.File
import java.io.RandomAccessFile
import kotlin.random.Random

/** Real recorded instruments (CC0 VSCO, from the 0.4.0 game) + the zap made from noise. Silent when the phone is on silent. */
class Sfx(private val c: Context) {
    companion object { const val TICK = 0; const val BOOM = 1; const val SLIDE = 2; const val ZAP = 3 }
    private val pool = SoundPool.Builder().setMaxStreams(8)
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build()
    private val ids = IntArray(4)
    init {
        ids[TICK] = c.assets.openFd("sfx/rim_1.ogg").use { pool.load(it, 1) }
        ids[BOOM] = c.assets.openFd("sfx/timpani_1.ogg").use { pool.load(it, 1) }
        ids[SLIDE] = c.assets.openFd("sfx/strings_D4.ogg").use { pool.load(it, 1) }
        ids[ZAP] = runCatching { pool.load(zapFile().path, 1) }.getOrDefault(0)
    }
    private fun loud() = c.getSystemService(AudioManager::class.java).ringerMode == AudioManager.RINGER_MODE_NORMAL
    fun play(id: Int, rate: Float, vol: Float) { if (ids[id] != 0 && loud()) pool.play(ids[id], vol, vol, 1, 0, rate.coerceIn(0.5f, 2f)) }
    fun release() = pool.release()

    /** a short crackle: noise through a falling band, 0.22 s */
    private fun zapFile(): File {
        val f = File(c.cacheDir, "zap.wav"); if (f.exists()) return f
        val rate = 22050; val n = (rate * 0.22).toInt(); val r = Random(7)
        val pcm = ByteArray(n * 2); var lp = 0f; var prev = 0f
        for (i in 0 until n) {
            val t = i / n.toFloat()
            val raw = (r.nextFloat() * 2 - 1) * (if (r.nextFloat() < 0.15f) 1f else 0.25f)
            val k = 0.9f - 0.7f * t; lp += (raw - lp) * k; val band = lp - prev * 0.6f; prev = lp
            val env = if (t < 0.04f) t / 0.04f else (1 - t) * (1 - t)
            val v = (band * env * 26000).toInt().coerceIn(-32767, 32767)
            pcm[i * 2] = (v and 255).toByte(); pcm[i * 2 + 1] = (v shr 8).toByte()
        }
        RandomAccessFile(f, "rw").use { o ->
            fun i32(v: Int) { o.write(v and 255); o.write((v shr 8) and 255); o.write((v shr 16) and 255); o.write((v shr 24) and 255) }
            fun i16(v: Int) { o.write(v and 255); o.write((v shr 8) and 255) }
            o.writeBytes("RIFF"); i32(36 + pcm.size); o.writeBytes("WAVEfmt "); i32(16); i16(1); i16(1); i32(rate); i32(rate * 2); i16(2); i16(16)
            o.writeBytes("data"); i32(pcm.size); o.write(pcm)
        }
        return f
    }
}
