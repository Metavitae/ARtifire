package com.metavitae.artifire

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** What happened, round by round (never the camera picture). CC reads it: adb shell run-as com.metavitae.artifire cat files/diary.txt */
object Diary {
    private val fmt = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US)
    fun write(c: Context, line: String) {
        runCatching {
            val f = File(c.filesDir, "diary.txt")
            if (f.length() > 400_000) f.writeText(f.readLines().takeLast(1500).joinToString("\n") + "\n")
            f.appendText(fmt.format(Date()) + "  " + line + "\n")
        }
    }
}
