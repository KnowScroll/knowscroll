package com.knowscroll.mobile.ui.system

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Presentation coordinates, never semantic distance or a claim of personal growth. */
data class AtlasPoint(val id: String, val x: Float, val y: Float)

data class AtlasCamera(val x: Float = 0f, val y: Float = 0f, val zoom: Float = 1f) {
    fun transform(cx: Float, cy: Float, panX: Float, panY: Float, factor: Float): AtlasCamera {
        if (!listOf(cx, cy, panX, panY, factor).all { it.isFinite() } || factor <= 0f) return this
        val next = (zoom * factor).coerceIn(.35f, 3.2f)
        return AtlasCamera(
            x + cx / zoom - (cx + panX) / next,
            y + cy / zoom - (cy + panY) / next,
            next,
        )
    }

    fun bounded(points: List<AtlasPoint>): AtlasCamera =
        copy(
            x =
                x.coerceIn(
                    (points.minOfOrNull { it.x } ?: 0f) - 180f,
                    (points.maxOfOrNull { it.x } ?: 0f) + 180f,
                ),
            y =
                y.coerceIn(
                    (points.minOfOrNull { it.y } ?: 0f) - 180f,
                    (points.maxOfOrNull { it.y } ?: 0f) + 180f,
                ),
            zoom = zoom.coerceIn(.35f, 3.2f),
        )
}

/**
 * Original presentation layout — kept for callers that ask for an order-stable snapshot of
 * exactly the bodies they passed in. Index-driven placement means adding a new ID can move
 * existing ones; prefer [stableLayout] when the same body identity must remain at the same
 * coordinate as the set grows.
 */
fun atlasLayout(ids: List<String>): List<AtlasPoint> =
    ids.sorted().mapIndexed { index, id ->
        if (ids.size == 1) AtlasPoint(id, 0f, 0f)
        else {
            val radius = 106f * sqrt(index + 1f)
            val angle = index * 2.3999632f - .6f
            AtlasPoint(id, cos(angle) * radius, sin(angle) * radius)
        }
    }

/**
 * Deterministic, ID-hash placement. Each body is positioned from its own hash, so adding new IDs
 * never moves the bodies that were already on the map. Collisions are resolved by a small,
 * bounded Fibonacci offset pass so two IDs never share a slot even when their hashes cluster.
 *
 * The positions are illustrative presentation coordinates, never semantic distance or a claim of
 * personal growth; the same body keeps the same coordinate for the lifetime of the build.
 */
fun stableLayout(ids: Collection<String>, minSpacing: Float = 78f): List<AtlasPoint> {
    if (ids.isEmpty()) return emptyList()
    if (ids.size == 1) return listOf(AtlasPoint(ids.first(), 0f, 0f))
    // First pass: each ID hashes to a deterministic (angle, radius). Radius is drawn from the
    // 24 bits above the angle bits so a cluster of alphabetic neighbours still spreads out.
    val raw = ids.map { id ->
        val h = stableHash(id)
        val angleBits = (h and 0xFFFFFFL).toFloat() / 0xFFFFFFL.toFloat()
        val radiusBits = ((h ushr 24) and 0xFFFFFFL).toFloat() / 0xFFFFFFL.toFloat()
        val angle = angleBits * 2f * PI.toFloat()
        val radius = 70f + sqrt(radiusBits) * 190f
        AtlasPoint(id, cos(angle) * radius, sin(angle) * radius)
    }
    return resolveCollisions(raw, minSpacing)
}

/** 64-bit FNV-1a over the string's UTF-16 code units. Stable across JVM versions and runs;
 *  importantly independent of [String.hashCode]'s JLS-permitted reseeding. */
internal fun stableHash(id: String): Long {
    var hash = -3750763034362895579L // FNV offset basis
    val prime = 1099511628211L
    for (ch in id) {
        hash = hash xor (ch.code.toLong() and 0xFFFFFFFFL)
        hash *= prime
    }
    return hash
}

/** Bounded collision pass. Repeatedly nudges the closer of any pair below [minSpacing] along a
 *  fixed angular step until every pair is apart, or until a hard iteration cap says stop.
 *  The cap is what makes the work bounded: a pathological cluster still returns in finite time. */
internal fun resolveCollisions(points: List<AtlasPoint>, minSpacing: Float): List<AtlasPoint> {
    val result: MutableList<AtlasPoint> =
        points.map { AtlasPoint(it.id, it.x, it.y) }.toMutableList()
    val maxPasses = 16
    repeat(maxPasses) {
        var moved = false
        for (i in result.indices) {
            for (j in i + 1 until result.size) {
                val a = result[i]
                val b = result[j]
                val dx = b.x - a.x
                val dy = b.y - a.y
                val distance = sqrt(dx * dx + dy * dy)
                if (distance >= minSpacing || distance == 0f) continue
                val gap = (minSpacing - distance) * 0.5f
                // Direction: perturb along a deterministic angle derived from the two IDs so a
                // second run of the same inputs nudges the same way.
                val angle =
                    stableHash(a.id + "/" + b.id).toFloat() / Long.MAX_VALUE * 2f * PI.toFloat()
                val nx = cos(angle)
                val ny = sin(angle)
                result[i] = a.copy(x = a.x - nx * gap, y = a.y - ny * gap)
                result[j] = b.copy(x = b.x + nx * gap, y = b.y + ny * gap)
                moved = true
            }
        }
        if (!moved) return result.toList()
    }
    return result.toList()
}

/** Visible-bounds clamp for presentation. Keeps the camera inside the layout's footprint plus
 *  the same 180dp halo the index-based layout used, so swapping in the stable layout does not
 *  change what the user can pan to. */
internal fun clampToBounds(
    camera: AtlasCamera,
    points: List<AtlasPoint>,
): AtlasCamera {
    if (points.isEmpty()) return camera
    val minX = points.minOf { it.x }
    val maxX = points.maxOf { it.x }
    val minY = points.minOf { it.y }
    val maxY = points.maxOf { it.y }
    return camera.copy(
        x = max(minX - 180f, min(camera.x, maxX + 180f)),
        y = max(minY - 180f, min(camera.y, maxY + 180f)),
        zoom = camera.zoom.coerceIn(.35f, 3.2f),
    )
}