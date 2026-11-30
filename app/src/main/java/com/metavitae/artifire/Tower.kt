package com.metavitae.artifire

import kotlin.random.Random

/**
 * ARtifire's rules (0.5.0, moved over from the 0.4.0 web game the founder confirmed: "Yes, this is it", "It fell fair").
 * A Jenga tower made of Tetris-like pieces: a solid W x W column, H floors, every cell belongs to one piece.
 * Touch a piece and slide it the way it comes out. Right way: it slides out (+1). Wrong way: it is stuck, zaps and
 * shoves what is in the way. Every move adds wobble; pieces left with nothing under them drop; too much wobble = it falls.
 * Cells are (x, y, z) with y up; the tower stands centred on the table.
 */
class Tower(seed: Long, val w: Int = 4, val h: Int = 10) {
    class Piece(val id: Int, val name: String, val cells: MutableList<IntArray>) {
        var out = false
        /** the shove a wrong move gave it (cells, small) */
        val push = FloatArray(3)
        var colour = 0
        /** 0 = it shows on the outside of the tower, 1 = all inside */
        var inner = false
        val lowest get() = cells.minOf { it[1] }
        var dropped = 0
    }

    companion object {
        const val WOBBLE_MOVE = 0.5f; const val WOBBLE_WRONG = 3f; const val WOBBLE_PER_BLOCKER = 2f; const val WOBBLE_DROP = 1f
        const val MAX_WOBBLE = 26f
        /** out sideways, or lift up (never down into the table) */
        val DIRS = arrayOf(intArrayOf(1, 0, 0), intArrayOf(-1, 0, 0), intArrayOf(0, 0, 1), intArrayOf(0, 0, -1), intArrayOf(0, 1, 0))

        private fun c(vararg p: Int) = p.toList().chunked(3).map { it.toIntArray() }
        val BLOCKS = listOf(
            "rod" to c(0,0,0, 1,0,0, 2,0,0, 3,0,0), "square" to c(0,0,0, 1,0,0, 0,1,0, 1,1,0),
            "tee" to c(0,0,0, 1,0,0, 2,0,0, 1,1,0), "ell" to c(0,0,0, 1,0,0, 2,0,0, 0,1,0),
            "zig" to c(0,0,0, 1,0,0, 1,1,0, 2,1,0), "tripod" to c(0,0,0, 1,0,0, 0,1,0, 0,0,1),
            "screwL" to c(0,0,0, 1,0,0, 1,1,0, 1,1,1), "screwR" to c(0,0,0, 1,0,0, 1,1,0, 0,0,1),
            "cross" to c(1,0,0, 0,1,0, 1,1,0, 2,1,0, 1,2,0), "jack" to c(1,1,1, 0,1,1, 2,1,1, 1,0,1, 1,2,1, 1,1,0, 1,1,2),
            "cup" to c(0,0,0, 1,0,0, 2,0,0, 0,1,0, 2,1,0), "stair" to c(0,0,0, 1,0,0, 1,1,0, 2,1,0, 2,2,0),
            "crank" to c(0,0,0, 1,0,0, 2,0,0, 2,1,0, 2,1,1, 2,1,2))
        val FILLERS = listOf("trio" to c(0,0,0, 1,0,0, 2,0,0), "bend" to c(0,0,0, 1,0,0, 0,1,0), "duo" to c(0,0,0, 1,0,0), "bit" to c(0,0,0))

        /** every distinct 3D turn of a set of cubes (up to 24) */
        fun turnsOf(cells: List<IntArray>): List<List<IntArray>> {
            val rx = { p: IntArray -> intArrayOf(p[0], -p[2], p[1]) }; val ry = { p: IntArray -> intArrayOf(p[2], p[1], -p[0]) }
            fun norm(cs: List<IntArray>): List<IntArray> {
                val m = IntArray(3) { k -> cs.minOf { it[k] } }
                return cs.map { p -> IntArray(3) { p[it] - m[it] } }.sortedWith(compareBy({ it[0] }, { it[1] }, { it[2] }))
            }
            val seen = LinkedHashMap<String, List<IntArray>>()
            var frontier = listOf(cells)
            while (frontier.isNotEmpty()) {
                val next = ArrayList<List<IntArray>>()
                for (cs in frontier) {
                    val n = norm(cs); val key = n.joinToString(";") { it.joinToString(",") }
                    if (key in seen) continue
                    seen[key] = n; next.add(cs.map(rx)); next.add(cs.map(ry))
                }
                frontier = next
            }
            return seen.values.toList()
        }
        private val TURNS = (BLOCKS + FILLERS).associate { it.first to turnsOf(it.second) }
    }

    val grid = IntArray(w * w * h) { -1 }
    val pieces = ArrayList<Piece>()
    fun idx(x: Int, y: Int, z: Int) = (y * w + z) * w + x
    fun inside(x: Int, y: Int, z: Int) = x in 0 until w && z in 0 until w && y in 0 until h
    fun at(x: Int, y: Int, z: Int) = if (inside(x, y, z)) grid[idx(x, y, z)] else -1

    var wobble = 0f; private set
    var pulled = 0; private set
    var wrong = 0; private set
    var moves = 0; private set
    val fell get() = wobble >= MAX_WOBBLE
    val leanDir: Float

    init {
        val r = Random(seed)
        leanDir = r.nextFloat() * 6.2832f
        // fill every cell, bottom up, with a random piece in a random turn that fits
        for (y in 0 until h) for (z in 0 until w) for (x in 0 until w) {
            if (grid[idx(x, y, z)] != -1) continue
            var placed: Pair<String, List<IntArray>>? = null
            loop@ for (list in listOf(BLOCKS.shuffled(r), FILLERS)) for ((name, _) in list) for (turn in TURNS.getValue(name).shuffled(r)) for (a in turn) {
                val cells = turn.map { intArrayOf(it[0] - a[0] + x, it[1] - a[1] + y, it[2] - a[2] + z) }
                if (cells.all { inside(it[0], it[1], it[2]) && grid[idx(it[0], it[1], it[2])] == -1 }) { placed = name to cells; break@loop }
            }
            val p = placed!!
            val pc = Piece(pieces.size, p.first, p.second.toMutableList())
            pieces.add(pc); for (c in pc.cells) grid[idx(c[0], c[1], c[2])] = pc.id
        }
        for (pc in pieces) pc.inner = pc.cells.none { it[0] == 0 || it[0] == w - 1 || it[2] == 0 || it[2] == w - 1 || it[1] == h - 1 }
        colourPieces(r)
    }

    /** neighbours never share a colour (founder chose route 1: the inside always shows, each piece its own colour) */
    private fun colourPieces(r: Random) {
        val n = Palette.PIECES.size
        for (pc in pieces) {
            val near = HashSet<Int>()
            for (c in pc.cells) for (d in arrayOf(intArrayOf(1,0,0), intArrayOf(-1,0,0), intArrayOf(0,1,0), intArrayOf(0,-1,0), intArrayOf(0,0,1), intArrayOf(0,0,-1))) {
                val o = at(c[0] + d[0], c[1] + d[1], c[2] + d[2]); if (o >= 0 && o != pc.id && o < pc.id) near.add(pieces[o].colour)
            }
            val free = (0 until n).filter { it !in near }
            pc.colour = if (free.isEmpty()) r.nextInt(n) else free[r.nextInt(free.size)]
        }
    }

    /** the pieces in the way if [pc] slides along [d] (empty = it comes out) */
    fun blockersOf(pc: Piece, d: IntArray): Set<Int> {
        val bl = HashSet<Int>()
        for (c in pc.cells) {
            var x = c[0]; var y = c[1]; var z = c[2]
            while (true) {
                x += d[0]; y += d[1]; z += d[2]
                if (!inside(x, y, z)) break
                val v = grid[idx(x, y, z)]
                if (v == pc.id || v == -1) continue
                bl.add(v); break
            }
        }
        return bl
    }
    fun freeDirs(pc: Piece) = DIRS.filter { blockersOf(pc, it).isEmpty() }

    class Result(val ok: Boolean, val blockers: Set<Int>, val drops: List<Piece>)

    fun tryMove(pc: Piece, d: IntArray): Result {
        moves++
        val bl = blockersOf(pc, d)
        if (bl.isEmpty()) {
            for (c in pc.cells) grid[idx(c[0], c[1], c[2])] = -1
            pc.out = true; pulled++
            wobble += WOBBLE_MOVE
            val drops = settle()
            wobble += minOf(3f, WOBBLE_DROP * drops.size)   // one pull can cost at most +3 in drops
            return Result(true, bl, drops)
        }
        wrong++
        for (b in bl) { val o = pieces[b]; for (k in 0..2) o.push[k] = (o.push[k] + d[k] * 0.05f).coerceIn(-0.22f, 0.22f) }
        wobble += WOBBLE_WRONG + WOBBLE_PER_BLOCKER * minOf(3, bl.size)
        return Result(false, bl, emptyList())
    }

    private fun supported(pc: Piece) = pc.cells.any { (x, y, z) -> y == 0 || at(x, y - 1, z).let { it != -1 && it != pc.id } }

    /** pieces left with nothing under them drop down (what you take away can let others fall) */
    private fun settle(): List<Piece> {
        val moved = LinkedHashSet<Piece>()
        var changed = true; var guard = 0
        while (changed && guard++ < 200) {
            changed = false
            for (pc in pieces) {
                if (pc.out || supported(pc)) continue
                for (c in pc.cells) grid[idx(c[0], c[1], c[2])] = -1
                for (c in pc.cells) c[1]--
                for (c in pc.cells) grid[idx(c[0], c[1], c[2])] = pc.id
                pc.dropped++; moved.add(pc); changed = true
            }
        }
        return moved.toList()
    }

    val left get() = pieces.count { !it.out }
}

/** The colours: each piece its own (cool, bright), and the danger the tower warms toward as it leans. */
object Palette {
    val PIECES = intArrayOf(0x39C8FF, 0x3DFF9A, 0xB78CFF, 0x4A7BFF, 0x2EF0E0, 0xF06BFF, 0x9CFF4A)
    const val WARM = 0xFF9A2E
    const val HOT = 0xFF3B3B
    const val PICKED = 0xFFFFFF
}
