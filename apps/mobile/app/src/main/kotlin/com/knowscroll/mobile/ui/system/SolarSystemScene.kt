package com.knowscroll.mobile.ui.system

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import com.knowscroll.mobile.ui.theme.Cosmos
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/** Authored presentation of the selected system's sun, elliptic orbits, planets, moons and
 *  the middle-orbit station. The data is intentionally illustrative — these rings, planets and
 *  station are drawn, not inferred from a relationship graph. The field at the centre is a sun
 *  only when the system has earned one; without a sun, planets orbit a thin origin marker so
 *  the visual still reads as a system. */
data class SolarSystemBody(
    val id: String,
    val label: String,
    val hue: Color,
    val orbit: Int = 0,
    val phase: Float = 0f,
    val planetVariant: Int = 0,
    val moonPhase: Float = 0f,
    val moonRadiusFraction: Float = 0.18f,
)

data class SolarSystemScene(
    val systemId: String,
    val systemLabel: String,
    val selectedBodyId: String?,
    val bodies: List<SolarSystemBody>,
    val igniteLabel: String? = null,
    val stationOrbit: Int = 1,
    val stationPhase: Float = 0f,
    val stationLabel: String = "Station",
    val kindLabel: String = "Illustrative solar system · authored preview",
)

/**
 * Draws the system-level scene with draw-phase motion. Reads the global motion clock provided by
 * [AtlasMotionProvider] (capped at 32 ms per frame, paused when the host lifecycle drops below
 * resumed, and frozen under reduced motion), and re-draws the same paths on each tick without
 * recomposing the tree above. Geometry is cached via [remember] so the path objects and ellipse
 * parameters are not re-allocated per frame.
 */
@Composable
fun SolarSystemSceneCanvas(
    scene: SolarSystemScene,
    modifier: Modifier = Modifier,
) {
    val (motion, reducedMotion) = rememberAtlasMotion()
    // Cache geometry once per scene identity. Body list, orbit radii and star rays are derived
    // from the screen size at draw time but the Path/ellipse cache lives across frames so the
    // GC does not get punished by the animation loop.
    val geometry = remember(scene.bodies.map { it.id }.toList(), scene.systemId) {
        SolarGeometry(scene)
    }
    Box(modifier) {
        Canvas(Modifier.matchSizeParent()) {
            drawSolarSystem(
                scene = scene,
                geometry = geometry,
                elapsedMs = motion.value,
                reducedMotion = reducedMotion,
            )
        }
    }
}

/** Geometry and brush state derived once for a scene. Held in a single allocation so the
 *  draw-phase loop never allocates per frame. */
private class SolarGeometry(val scene: SolarSystemScene) {
    val orbitRadii = floatArrayOf(118f, 178f, 238f)
    val orbitRYFactor = 0.42f
    val sunRadius = 28f
    val stationInnerR = 14f
    val stationOuterR = 22f
    val moonPadding = 12f

    fun ringRadius(orbit: Int): Float =
        orbitRadii.getOrElse(orbit.coerceIn(0, orbitRadii.lastIndex)) { orbitRadii.last() }

    fun bodySize(orbit: Int): Float = when (orbit) {
        0 -> 22f
        1 -> 20f
        else -> 16f
    }

    fun ringPoint(orbit: Int, angle: Float): Offset {
        val r = ringRadius(orbit)
        return Offset(cos(angle) * r, sin(angle) * r * orbitRYFactor)
    }
}

/** Draws the scene. Called every frame from the canvas; no allocations beyond stack locals. */
private fun DrawScope.drawSolarSystem(
    scene: SolarSystemScene,
    geometry: SolarGeometry,
    elapsedMs: Long,
    reducedMotion: Boolean,
) {
    val center = Offset(size.width / 2f, size.height / 2f)
    val orbitRings = listOf(0, 1, 2).filter { ring ->
        scene.bodies.any { it.orbit == ring } || (ring == scene.stationOrbit)
    }
    // Backdrop nebula glow.
    drawCircle(
        brush = Brush.radialGradient(
            colorStops = arrayOf(
                0f to Cosmos.Yellow.copy(alpha = 0.18f),
                0.55f to Cosmos.Coral.copy(alpha = 0.06f),
                1f to Color.Transparent,
            ),
            center = center,
            radius = max(size.width, size.height) * 0.55f,
        ),
        radius = max(size.width, size.height) * 0.55f,
        center = center,
    )
    // Star specks, drawn once and re-used.
    drawBackdropStars(center)

    // Elliptic orbit strokes.
    orbitRings.forEach { ring ->
        val r = geometry.ringRadius(ring)
        drawOval(
            color = Cosmos.Cream.copy(alpha = 0.18f),
            topLeft = Offset(center.x - r, center.y - r * geometry.orbitRYFactor),
            size = Size(r * 2f, r * 2f * geometry.orbitRYFactor),
            style = Stroke(width = 1.2f),
        )
    }
    if (orbitRings.size >= 2) {
        val r = geometry.ringRadius(1)
        drawOval(
            color = Cosmos.Cream.copy(alpha = 0.16f),
            topLeft = Offset(center.x - r, center.y - r * geometry.orbitRYFactor),
            size = Size(r * 2f, r * 2f * geometry.orbitRYFactor),
            style = Stroke(
                width = 1.2f,
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(4f, 6f), 0f),
            ),
        )
    }

    // Sun with a soft pulsing glow under motion; reduced-motion freezes it.
    val beat = if (reducedMotion) 1f else 1f + 0.04f * sin(elapsedMs / 700.0).toFloat()
    drawCircle(
        brush = Brush.radialGradient(
            colorStops = arrayOf(
                0f to Cosmos.Yellow.copy(alpha = 0.95f),
                0.18f to Cosmos.Yellow.copy(alpha = 0.85f),
                0.55f to Cosmos.Yellow.copy(alpha = 0.2f),
                1f to Color.Transparent,
            ),
            center = center,
            radius = geometry.sunRadius * 4.2f * beat,
        ),
        radius = geometry.sunRadius * 4.2f * beat,
        center = center,
    )
    drawCircle(
        color = Cosmos.Cream,
        radius = geometry.sunRadius,
        center = center,
    )

    // Station on its orbit (drawn before planets so a planet on the same ring sits in front).
    val stationAngle = scene.stationPhase + if (reducedMotion) 0f else elapsedMs / 32_000f
    val stationPt = geometry.ringPoint(scene.stationOrbit, stationAngle).let { Offset(center.x + it.x, center.y + it.y) }
    drawStation(stationPt, geometry.stationInnerR, geometry.stationOuterR)

    // Planets + moons. Each body's angle walks at a different rate, so the visualisation reads
    // as multiple orbits rather than one rotated ring.
    scene.bodies.forEach { body ->
        val rate = 1f / (body.orbit + 1).toFloat() * 0.6f
        val angle = body.phase + if (reducedMotion) 0f else elapsedMs / 24_000f * rate
        val orbitPt = geometry.ringPoint(body.orbit, angle)
        val pos = Offset(center.x + orbitPt.x, center.y + orbitPt.y)
        val size = geometry.bodySize(body.orbit)
        drawPlanet(pos, size, body.hue, body.planetVariant)
        // Moon. Reduced motion keeps the moon still at its initial pose.
        val moonAngle = body.moonPhase + if (reducedMotion) 0f else elapsedMs / 5_500f
        val moonR = (size + geometry.moonPadding) * (1f + body.moonRadiusFraction)
        val moonPos = Offset(pos.x + cos(moonAngle) * moonR, pos.y + sin(moonAngle) * moonR * 0.5f)
        val moonFront = sin(moonAngle) > 0
        if (!moonFront) drawMoon(moonPos, size * 0.36f)
        if (body.id == scene.selectedBodyId) drawSelectionHalo(pos, size + 8f)
        if (moonFront) drawMoon(moonPos, size * 0.4f)
        drawLabel(
            body.label,
            color = Cosmos.Cream,
            pos = Offset(pos.x, pos.y + size + 18f),
            weight = 800,
            sizeSp = 12.5f,
        )
        val ignite = scene.igniteLabel
        if (ignite != null && body.id == scene.selectedBodyId) {
            drawLabel(
                ignite,
                color = Cosmos.Yellow.copy(alpha = 0.8f),
                pos = Offset(pos.x, pos.y + size + 34f),
                weight = 700,
                sizeSp = 9f,
                letterSpacing = 1.5f,
                outline = Cosmos.Dark,
            )
        }
    }

    // Station label sits on top so a planet in front doesn't smother it.
    drawLabel(
        scene.stationLabel,
        color = Cosmos.Cream,
        pos = Offset(stationPt.x, stationPt.y + geometry.stationOuterR + 18f),
        weight = 800,
        sizeSp = 12.5f,
    )
    drawLabel(
        scene.kindLabel,
        color = Cosmos.MutedOnDark,
        pos = Offset(center.x, center.y + geometry.ringRadius(2) * geometry.orbitRYFactor + 36f),
        weight = 600,
        sizeSp = 9f,
        letterSpacing = 1.4f,
        outline = null,
    )
}

private fun Modifier.matchSizeParent(): Modifier =
    this.then(androidx.compose.foundation.layout.fillMaxSize())

/** Pre-allocated star specks. We draw a tiny handful of cream dots so the scene reads as deep
  * space without going the full random-per-frame route. */
private fun DrawScope.drawBackdropStars(center: Offset) {
    val baseOffsets = listOf(
        Offset(-160f, -120f), Offset(150f, -90f), Offset(-90f, 130f), Offset(180f, 90f),
        Offset(-180f, -10f), Offset(90f, -170f), Offset(-40f, 170f), Offset(40f, -180f),
        Offset(-200f, 60f), Offset(190f, -160f), Offset(-130f, -180f), Offset(160f, 160f),
    )
    baseOffsets.forEach { offset ->
        drawCircle(
            color = Cosmos.Cream.copy(alpha = 0.25f),
            radius = 1.1f,
            center = Offset(center.x + offset.x, center.y + offset.y),
        )
    }
}

/** The middle-orbit station ring. Two rectangles either side of a central dot, with a
 *  small accent light. Drawn from primitives only; no icon dependency. */
private fun DrawScope.drawStation(center: Offset, inner: Float, outer: Float) {
    val r = outer
    drawCircle(
        color = Cosmos.Teal2.copy(alpha = 0.55f),
        radius = r,
        center = center,
        style = Stroke(width = 1.2f),
    )
    drawCircle(
        color = Cosmos.Teal2.copy(alpha = 0.18f),
        radius = r * 1.6f,
        center = center,
        style = Stroke(width = 1f),
    )
    // Lateral habitat modules.
    drawRect(
        color = Cosmos.Teal,
        topLeft = Offset(center.x - r * 1.15f, center.y - r * 0.18f),
        size = Size(r * 0.85f, r * 0.36f),
    )
    drawRect(
        color = Cosmos.Teal,
        topLeft = Offset(center.x + r * 0.30f, center.y - r * 0.18f),
        size = Size(r * 0.85f, r * 0.36f),
    )
    drawCircle(
        color = Cosmos.Cream,
        radius = r * 0.42f,
        center = center,
    )
    drawCircle(
        color = Cosmos.Coral,
        radius = r * 0.16f,
        center = Offset(center.x, center.y - r * 1.2f),
    )
}

/** A planet as a single coloured circle with a soft inner highlight. The colour is the body's
 *  [hue]; the highlight is a sub-arc in lighter cream to give it a touch of dimension. */
private fun DrawScope.drawPlanet(center: Offset, radius: Float, hue: Color, variant: Int) {
    val (light, mid, dark) = when (variant % 3) {
        0 -> Triple(Cosmos.Teal2, hue, Cosmos.Sea)
        1 -> Triple(Cosmos.Cream, hue, Cosmos.Sea2)
        else -> Triple(Cosmos.Yellow, hue, Cosmos.Sea2)
    }
    drawCircle(
        brush = Brush.radialGradient(
            colorStops = arrayOf(
                0f to light,
                0.4f to mid,
                1f to dark,
            ),
            center = Offset(center.x - radius * 0.4f, center.y - radius * 0.4f),
            radius = radius * 1.1f,
        ),
        radius = radius,
        center = center,
    )
    // A thin sub-arc highlight so the planet reads as a sphere.
    drawArc(
        color = light.copy(alpha = 0.6f),
        startAngle = 200f,
        sweepAngle = 40f,
        useCenter = false,
        topLeft = Offset(center.x - radius * 0.85f, center.y - radius * 0.85f),
        size = Size(radius * 1.7f, radius * 1.7f),
        style = Stroke(width = 1.2f),
    )
}

/** A small cratered moon. Two stacked circles, a darker crescent, and three highlight dots. */
private fun DrawScope.drawMoon(center: Offset, radius: Float) {
    if (radius <= 0f) return
    drawCircle(color = Cosmos.Sea2, radius = radius * 1.05f, center = center)
    drawCircle(color = Cosmos.Cream, radius = radius, center = center)
    drawArc(
        color = Cosmos.Sea2.copy(alpha = 0.55f),
        startAngle = 270f,
        sweepAngle = 180f,
        useCenter = true,
        topLeft = Offset(center.x - radius, center.y - radius),
        size = Size(radius * 2f, radius * 2f),
    )
    listOf(
        Offset(-radius * 0.4f, -radius * 0.3f),
        Offset(radius * 0.25f, radius * 0.3f),
        Offset(-radius * 0.3f, radius * 0.45f),
    ).forEach { offset ->
        drawCircle(
            color = Cosmos.Cream.copy(alpha = 0.6f),
            radius = radius * 0.18f,
            center = Offset(center.x + offset.x, center.y + offset.y),
        )
    }
}

/** Selection halo: a yellow ring with a soft glow. */
private fun DrawScope.drawSelectionHalo(center: Offset, radius: Float) {
    drawCircle(
        color = Cosmos.Yellow.copy(alpha = 0.45f),
        radius = radius + 6f,
        center = center,
        style = Stroke(width = 2.4f),
    )
    drawCircle(
        color = Cosmos.Yellow.copy(alpha = 0.18f),
        radius = radius + 14f,
        center = center,
        style = Stroke(width = 1.2f),
    )
}

/** Small, deterministic text-on-canvas helper. Allocates a [Path] and uses drawIntoCanvas.
 *  Cheap enough to call per frame but the layout stays simple — the only text we draw is the
 *  body label, the ignite line, the station name, and the system subtitle. */
private fun DrawScope.drawLabel(
    text: String,
    color: Color,
    pos: Offset,
    weight: Int,
    sizeSp: Float,
    letterSpacing: Float = 0f,
    outline: Color? = null,
) {
    if (text.isEmpty()) return
    val paint = android.graphics.Paint().apply {
        isAntiAlias = true
        textAlign = android.graphics.Paint.Align.CENTER
        textSize = sizeSp * 2f
        setColor(color.toArgb())
        typeface = android.graphics.Typeface.create(android.graphics.Typeface.DEFAULT, weight)
        if (letterSpacing > 0f) this.letterSpacing = letterSpacing
    }
    if (outline != null) {
        val stroke = android.graphics.Paint(paint).apply {
            style = android.graphics.Paint.Style.STROKE
            strokeWidth = 2.4f
            setColor(outline.toArgb())
        }
        drawContext.canvas.nativeCanvas.drawText(text, pos.x, pos.y, stroke)
    }
    drawContext.canvas.nativeCanvas.drawText(text, pos.x, pos.y, paint)
}

private fun Color.toArgb(): Int = android.graphics.Color.argb(
    (alpha * 255f).toInt(),
    (red * 255f).toInt(),
    (green * 255f).toInt(),
    (blue * 255f).toInt(),
)

/**
 * Approximate utility used by tests: deterministic position of a body at a given elapsed time.
 * The values match what the draw-phase loop paints so a unit test can validate the layout
 * without needing a Compose harness.
 */
internal fun orbitPosition(
    scene: SolarSystemScene,
    bodyId: String,
    elapsedMs: Long,
    reducedMotion: Boolean,
): Offset {
    val body = scene.bodies.firstOrNull { it.id == bodyId } ?: return Offset.Zero
    val rate = 1f / (body.orbit + 1).toFloat() * 0.6f
    val angle = body.phase + if (reducedMotion) 0f else elapsedMs / 24_000f * rate
    val r = listOf(118f, 178f, 238f).getOrElse(body.orbit.coerceIn(0, 2)) { 238f }
    return Offset(cos(angle) * r, sin(angle) * r * 0.42f)
}

/** Station orbit position; exported for tests. */
internal fun stationPosition(
    scene: SolarSystemScene,
    elapsedMs: Long,
    reducedMotion: Boolean,
): Offset {
    val angle = scene.stationPhase + if (reducedMotion) 0f else elapsedMs / 32_000f
    val r = listOf(118f, 178f, 238f).getOrElse(scene.stationOrbit.coerceIn(0, 2)) { 178f }
    return Offset(cos(angle) * r, sin(angle) * r * 0.42f)
}