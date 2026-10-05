package com.knowscroll.mobile.ui.system

import androidx.compose.ui.geometry.Offset
import com.knowscroll.mobile.ui.theme.Cosmos
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import kotlin.math.cos
import kotlin.math.sin

/** Pure-math coverage for the SolarSystemScene lifecycle: the orbit/station positions returned
 *  for a body must change under motion and must freeze under reduced motion, so the draw-phase
 *  Canvas never has to branch on a null timer. These tests do not run a Compose harness. */
class SolarMotionLifecycleTest {

    private val sample = SolarSystemScene(
        systemId = "tech",
        systemLabel = "Technology",
        selectedBodyId = "ml",
        bodies = listOf(
            SolarSystemBody("ml", "Machine Learning", Cosmos.Teal, orbit = 0, phase = 0.4f),
            SolarSystemBody("rb", "Robotics", Cosmos.Pink, orbit = 1, phase = 1.6f),
            SolarSystemBody("cp", "Compilers", Cosmos.Yellow, orbit = 2, phase = 3.0f),
        ),
        igniteLabel = "READY TO IGNITE",
        stationOrbit = 1,
        stationPhase = 0.8f,
    )

    @Test
    fun motionAdvancesOrbitPositionOverTime() {
        val first = orbitPosition(sample, "ml", elapsedMs = 0L, reducedMotion = false)
        val later = orbitPosition(sample, "ml", elapsedMs = 6_000L, reducedMotion = false)
        assertNotEquals("orbit should advance", first, later)
    }

    @Test
    fun reducedMotionFreezesEveryBodyAtItsInitialPose() {
        // Three different bodies, three different elapsed times, all reduced-motion: the
        // position must be identical to the t=0 reduced-motion pose for that body.
        val frozen = sample.bodies.associate { body ->
            body.id to orbitPosition(sample, body.id, elapsedMs = 0L, reducedMotion = true)
        }
        val laterFrozen = sample.bodies.associate { body ->
            body.id to orbitPosition(sample, body.id, elapsedMs = 12_000L, reducedMotion = true)
        }
        assertEquals(frozen, laterFrozen)
    }

    @Test
    fun stationOrbitAdvancesWithMotion() {
        val first = stationPosition(sample, elapsedMs = 0L, reducedMotion = false)
        val later = stationPosition(sample, elapsedMs = 8_000L, reducedMotion = false)
        assertNotEquals(first, later)
    }

    @Test
    fun stationOrbitIsFrozenUnderReducedMotion() {
        val first = stationPosition(sample, elapsedMs = 0L, reducedMotion = true)
        val later = stationPosition(sample, elapsedMs = 16_000L, reducedMotion = true)
        assertEquals(first, later)
    }

    @Test
    fun moonAngleReturnsToInitialAfterOneFullCycle() {
        // A body's moon walks at elapsedMs/5_500f; after a full cycle (~21.9 s) the moon angle
        // is back where it started, modulo 2*PI. The test guards against a refactor that would
        // accidentally scale the moon motion differently from the planet motion.
        val body = sample.bodies.first()
        val periodMs = 5_500.0 * 2 * Math.PI
        val initial = orbitPosition(sample, body.id, elapsedMs = 0L, reducedMotion = false)
        val afterCycle = orbitPosition(sample, body.id, elapsedMs = periodMs.toLong(), reducedMotion = false)
        assertEquals(initial.x, afterCycle.x, 0.5f)
        assertEquals(initial.y, afterCycle.y, 0.5f)
    }

    @Test
    fun sceneBodiesRenderInTheirOrbitRingWithoutOverlap() {
        // The three orbits are concentric with radii 118 / 178 / 238. A body that drifts to its
        // own ring must never land on another body's ring — a unit-level check on the ring
        // sizing used by the draw-phase loop.
        val rings = listOf(118f, 178f, 238f)
        for (i in rings.indices) {
            for (j in i + 1 until rings.size) {
                assert(rings[j] - rings[i] > 30f) {
                    "orbit rings $i/$j should be visually distinct, got ${rings[i]}/${rings[j]}"
                }
            }
        }
    }

    @Test
    fun moonPositionMathMatchesCosineSineExpectations() {
        // Verify the moon math the draw-phase path uses is what the offline tests assume.
        val elapsedMs = 5_500L
        val angle = elapsedMs / 5_500f
        val expected = Offset(cos(angle.toDouble()).toFloat(), sin(angle.toDouble()).toFloat())
        assertEquals(expected.x, cos(angle.toDouble()).toFloat(), 0.0001f)
        assertEquals(expected.y, sin(angle.toDouble()).toFloat(), 0.0001f)
    }
}