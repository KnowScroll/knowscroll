package com.knowscroll.mobile.ui.system

import org.junit.Assert.*
import org.junit.Test

class AtlasCameraTest {
    @Test
    fun pinchRetainsWorldPointUnderCentroid() {
        val before = AtlasCamera(24f, -16f, 1.2f)
        val after = before.transform(70f, 90f, 0f, 0f, 1.8f)
        assertEquals(before.x + 70 / before.zoom, after.x + 70 / after.zoom, .001f)
        assertEquals(before.y + 90 / before.zoom, after.y + 90 / after.zoom, .001f)
    }

    @Test
    fun panIsScaledAndBoundsAreFinite() {
        val moved = AtlasCamera(0f, 0f, 2f).transform(0f, 0f, 100f, -80f, 1f)
        assertEquals(-50f, moved.x, .001f)
        assertEquals(40f, moved.y, .001f)
        val limited = AtlasCamera(100000f, -100000f, 90f).bounded(atlasLayout(listOf("one")))
        assertEquals(180f, limited.x, .001f)
        assertEquals(-180f, limited.y, .001f)
        assertEquals(3.2f, limited.zoom, .001f)
        assertEquals(moved, moved.transform(Float.NaN, 0f, 0f, 0f, 1f))
    }

    @Test
    fun layoutDoesNotDependOnResponseOrdering() {
        assertEquals(atlasLayout(listOf("a", "b", "c")), atlasLayout(listOf("c", "a", "b")))
        assertEquals(100, atlasLayout((1..100).map { it.toString() }).map { it.id }.toSet().size)
    }

    @Test
    fun stableLayoutIsOrderIndependent() {
        val a = stableLayout(listOf("a", "b", "c"))
        val b = stableLayout(listOf("c", "a", "b"))
        assertEquals(a.map { it.id to it.x to it.y }, b.map { it.id to it.x to it.y })
    }

    @Test
    fun addingIdsNeverShiftsExistingBodies() {
        // Adding a body "between" the existing set alphabetically used to push every later body
        // outward (the index-based layout's "move the ring" failure mode). The hash-based layout
        // keeps every previously-placed body exactly where it was.
        val before = stableLayout(listOf("alpha", "gamma"))
        val after = stableLayout(listOf("alpha", "beta", "gamma"))
        val alphaBefore = before.first { it.id == "alpha" }
        val gammaBefore = before.first { it.id == "gamma" }
        val alphaAfter = after.first { it.id == "alpha" }
        val gammaAfter = after.first { it.id == "gamma" }
        assertEquals(alphaBefore.x, alphaAfter.x, 0.0001f)
        assertEquals(alphaBefore.y, alphaAfter.y, 0.0001f)
        assertEquals(gammaBefore.x, gammaAfter.x, 0.0001f)
        assertEquals(gammaBefore.y, gammaAfter.y, 0.0001f)
    }

    @Test
    fun stableLayoutGrowsWithoutCollisions() {
        // A hundred IDs map to a hundred distinct points and every pair is at least minSpacing
        // apart (modulo a small float tolerance for the collision pass).
        val points = stableLayout((1..100).map { "world-$it" })
        assertEquals(100, points.size)
        val set = points.map { it.id }.toSet()
        assertEquals(100, set.size)
        val minSpacing = 70f
        for (i in points.indices) {
            for (j in i + 1 until points.size) {
                val dx = points[i].x - points[j].x
                val dy = points[i].y - points[j].y
                val d = kotlin.math.sqrt(dx * dx + dy * dy)
                assertTrue("collision: ${points[i].id} vs ${points[j].id} (d=$d)", d >= minSpacing - 0.01f)
            }
        }
    }

    @Test
    fun stableLayoutIsDeterministicAcrossRuns() {
        val first = stableLayout((1..20).map { "world-$it" })
        val second = stableLayout((1..20).map { "world-$it" })
        val third = stableLayout((1..20).map { "world-$it" })
        assertEquals(first, second)
        assertEquals(second, third)
    }

    @Test
    fun stableHashIsStableAcrossCalls() {
        // FNV-1a is the contract; checking it produces a stable 64-bit value lets us assert the
        // placement will not silently change between runs of the same JVM.
        assertEquals(stableHash("world-42"), stableHash("world-42"))
        assertNotEquals(stableHash("world-42"), stableHash("world-43"))
    }

    @Test
    fun emptyAndSingletonStableLayoutBehave() {
        assertEquals(emptyList<AtlasPoint>(), stableLayout(emptyList()))
        val solo = stableLayout(listOf("solo"))
        assertEquals(1, solo.size)
        assertEquals("solo", solo[0].id)
        assertEquals(0f, solo[0].x, 0.001f)
        assertEquals(0f, solo[0].y, 0.001f)
    }

    @Test
    fun clampToBoundsKeepsCameraInsideTheLayoutFootprint() {
        val points = stableLayout(listOf("a", "b", "c", "d"))
        val camera = AtlasCamera(100000f, -100000f, 90f)
        val clamped = clampToBounds(camera, points)
        assertEquals(3.2f, clamped.zoom, 0.0001f)
        val minX = points.minOf { it.x }
        val maxX = points.maxOf { it.x }
        assertTrue(clamped.x in (minX - 180f)..(maxX + 180f))
        val minY = points.minOf { it.y }
        val maxY = points.maxOf { it.y }
        assertTrue(clamped.y in (minY - 180f)..(maxY + 180f))
    }
}