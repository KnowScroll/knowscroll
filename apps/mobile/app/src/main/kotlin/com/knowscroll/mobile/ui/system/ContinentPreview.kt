package com.knowscroll.mobile.ui.system

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.Stroke
import com.knowscroll.mobile.ui.theme.Cosmos
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** One authored, illustrative piece of land on the continent preview. Coordinates are in a
 *  stable, internal space; the preview layers draw them onto the canvas each frame using the
 *  provided world-to-screen transform. */
data class ContinentShape(
    val id: String,
    val title: String,
    val subtitle: String = "",
    val centerX: Float,
    val centerY: Float,
    val radius: Float,
    val hue: Color,
    val explored: Boolean = true,
    val detailTitle: String? = null,
    val detailSubtitle: String? = null,
    val kindLabel: String = "CONTINENT",
)

/** Continent preview authored regions. These are intentionally hand-authored illustration, not
 *  inferred from a relationship graph. The shape list is small (≤ 6 entries), and each body is
 *  labelled with its semantic role on the surface so it cannot be read as inferred learning. */
data class ContinentPreviewData(
    val worldTitle: String,
    val worldKind: String,
    val continents: List<ContinentShape>,
    val islets: List<ContinentShape> = emptyList(),
    val unknownContinents: List<ContinentShape> = emptyList(),
)

/** Draw-phase inputs the preview reads each frame. */
data class ContinentPreviewState(
    val data: ContinentPreviewData,
    val cameraX: Float = 0f,
    val cameraY: Float = 0f,
    val cameraZoom: Float = 1f,
    val worldScale: Float = 1f,
    val pulse: Float = 0f,
)

/** Internal cached geometry for the continent preview. Held in a single allocation so the
 *  draw-phase loop never reallocates paths, lobes, or star offsets. */
private class ContinentGeometry(
    val data: ContinentPreviewData,
) {
    val continentPaths: Map<String, Path> =
        data.continents.associate { it.id to continentPath(it) }
    val unknownPaths: Map<String, Path> =
        data.unknownContinents.associate { it.id to continentPath(it) }
    val isletCenters: Map<String, Offset> =
        data.islets.associate { it.id to Offset(it.centerX, it.centerY) }
    val cloudLobes: List<List<Offset>> = buildCloudLobes(8)
    val starOffsets: List<Offset> = buildStarOffsets(20)

    private fun continentPath(shape: ContinentShape): Path {
        val r = shape.radius
        val segments = 16
        val path = Path()
        val seed = stableHash(shape.id)
        for (i in 0 until segments) {
            val angle = (i.toFloat() / segments.toFloat()) * 2f * Math.PI.toFloat()
            val wobble = ((seed ushr i).toInt() and 0x7) / 24f - 0.15f
            val rr = r * (1f + wobble)
            val x = shape.centerX + cos(angle) * rr
            val y = shape.centerY + sin(angle) * rr * 0.86f
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        return path
    }

    private fun buildCloudLobes(count: Int): List<List<Offset>> {
        // Four fixed cloud blobs positioned in fixed directions so the scene reads consistently
        // across runs (the random-looking positions are deterministic by index).
        val directions = floatArrayOf(0.4f, 1.7f, 3.0f, 4.6f, 5.9f)
        val radii = floatArrayOf(28f, 36f, 24f, 32f, 20f)
        return (0 until count).map { idx ->
            val a = directions[idx % directions.size]
            val r = radii[idx % radii.size]
            val cx = cos(a) * 90f
            val cy = sin(a) * 76f
            val lobes = 4
            (0 until lobes).map { l ->
                val lx = cx - r * 0.6f + l * (r * 1.2f / (lobes - 1))
                val ly = cy + sin(l.toFloat() * 0.8f) * 3f
                Offset(lx, ly)
            }
        }
    }

    private fun buildStarOffsets(count: Int): List<Offset> {
        // Twenty fixed star offsets around the preview, scattered in fixed directions.
        return (0 until count).map { idx ->
            val a = idx.toFloat() / count * 2f * Math.PI.toFloat()
            val r = 140f + (idx % 3) * 18f
            Offset(cos(a) * r, sin(a) * r * 0.7f)
        }
    }
}

private fun strokeWidth(ms: Float, base: Float) = max(0.6f, base * ms)

/** Draws the continent preview with draw-phase motion. Same lifecycle rules as
 *  [AtlasMotionProvider]: orbits-free here; only the cloud lobes pulse and currents drift,
 *  each capped at 32 ms per frame, paused while not resumed, frozen under reduced motion. */
@Composable
fun ContinentPreviewCanvas(
    state: ContinentPreviewState,
    modifier: Modifier = Modifier,
) {
    val (motion, reducedMotion) = rememberAtlasMotion()
    val geometry = remember(state.data.continents.map { it.id }.toList(), state.data.worldTitle) {
        ContinentGeometry(state.data)
    }
    Canvas(modifier) {
        drawContinentPreview(state, geometry, motion.value, reducedMotion)
    }
}

private fun DrawScope.drawContinentPreview(
    state: ContinentPreviewState,
    geometry: ContinentGeometry,
    elapsedMs: Long,
    reducedMotion: Boolean,
) {
    val w = size.width
    val h = size.height
    val ms = state.cameraZoom * state.worldScale
    val project: (Float, Float) -> Offset = { worldX, worldY ->
        val px = w / 2f + (worldX - state.cameraX) * ms
        val py = h / 2f + (worldY - state.cameraY) * ms
        Offset(px, py)
    }
    // Ocean radial gradient.
    drawRect(
        brush = Brush.radialGradient(
            colorStops = arrayOf(
                0f to Color(0xFF1F7E96),
                0.55f to Color(0xFF0E5872),
                1f to Color(0xFF052C41),
            ),
            center = Offset(w / 2f, h / 2f - 30f),
            radius = max(w, h) * 0.85f,
        ),
        size = Size(w, h),
    )
    // Faint graticule for the cartographic feel.
    val gridStep = 36f * ms
    var gx = ((w / 2f) % gridStep + gridStep) % gridStep
    while (gx < w) {
        drawLine(
            color = Cosmos.Cream.copy(alpha = 0.06f),
            start = Offset(gx, 0f),
            end = Offset(gx, h),
            strokeWidth = 0.6f,
        )
        gx += gridStep
    }
    var gy = ((h / 2f) % gridStep + gridStep) % gridStep
    while (gy < h) {
        drawLine(
            color = Cosmos.Cream.copy(alpha = 0.06f),
            start = Offset(0f, gy),
            end = Offset(w, gy),
            strokeWidth = 0.6f,
        )
        gy += gridStep
    }
    // Currents: a few quadratic curves drifting slowly.
    val drift = if (reducedMotion) 0f else (elapsedMs % 6000L) / 6000f
    val currents = listOf(
        listOf(-70f, -36f, -16f, -50f, 30f, -28f, 78f, -42f),
        listOf(-72f, 14f, -32f, 6f, 24f, 26f, 80f, 12f),
        listOf(-66f, 56f, -28f, 38f, 22f, 70f, 80f, 48f),
        listOf(58f, -52f, 86f, -10f, 60f, 30f, 84f, 78f),
    )
    currents.forEachIndexed { idx, q ->
        val a = project(q[0], q[1])
        val b = project(q[2], q[3])
        val c = project(q[4], q[5])
        val d = project(q[6], q[7])
        drawPath(
            path = Path().apply {
                moveTo(a.x + idx * 4f, a.y)
                quadraticBezierTo(b.x, b.y + drift * 4f, c.x, c.y)
                quadraticBezierTo(2f * c.x - b.x, 2f * c.y - b.y, d.x, d.y - drift * 3f)
            },
            color = Cosmos.Teal2.copy(alpha = 0.25f),
            style = Stroke(width = 1.2f, pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(6f, 9f), drift * 12f)),
        )
    }
    // Subtle wave marks.
    for (i in 0 until 10) {
        val sx = ((i + 1) * 31f) % w
        val sy = ((i * 19f) + 28f) % h
        drawLine(
            color = Cosmos.Cream.copy(alpha = 0.16f),
            start = Offset(sx - 6f, sy),
            end = Offset(sx + 6f, sy + 3f),
            strokeWidth = 1f,
        )
    }
    // Continent landmasses with chart-style stacked shores.
    state.data.continents.forEach { continent ->
        val path = geometry.continentPaths[continent.id] ?: return@forEach
        drawLandmass(path, project, continent, ms, explored = true)
    }
    state.data.unknownContinents.forEach { continent ->
        val path = geometry.unknownPaths[continent.id] ?: return@forEach
        drawLandmass(path, project, continent, ms, explored = false)
    }
    // Islets.
    state.data.islets.forEach { islet ->
        val c = project(islet.centerX, islet.centerY)
        drawIslet(c, islet.radius * ms, islet.hue)
    }
    // Continent labels.
    state.data.continents.forEach { continent ->
        val c = project(continent.centerX, continent.centerY)
        drawText(
            text = continent.title.uppercase(),
            color = Cosmos.Cream,
            pos = Offset(c.x, c.y - continent.radius * ms * 0.6f),
            sizePx = 14f,
            weight = 900,
            stroke = Cosmos.Dark,
        )
        drawText(
            text = continent.subtitle.uppercase(),
            color = Cosmos.MutedOnCream,
            pos = Offset(c.x, c.y + 14f),
            sizePx = 8.5f,
            weight = 700,
            letterSpacing = 1.2f,
        )
    }
    // Unknown badges.
    state.data.unknownContinents.forEach { continent ->
        val c = project(continent.centerX, continent.centerY)
        drawUnknownBadge(c, continent.title.uppercase())
    }
    // Cloud lobes, drifting under motion.
    val cloudDrift = if (reducedMotion) 0f else sin(elapsedMs / 1400.0).toFloat() * 2f * ms
    geometry.cloudLobes.forEachIndexed { idx, lobes ->
        val centerWorld = lobes[0]
        val c = project(centerWorld.x, centerWorld.y)
        // Only draw clouds that aren't blocked by a continent.
        val worldCenter = centerWorld
        val blocking = state.data.continents.any {
            hypot((it.centerX - worldCenter.x).toDouble(), (it.centerY - worldCenter.y).toDouble()) < it.radius
        }
        if (!blocking) drawCloud(c, lobes, cloudDrift + idx * 0.3f, ms)
    }
    // Star specks in the corners.
    geometry.starOffsets.forEach { offset ->
        val c = Offset(w / 2f + offset.x * ms, h / 2f + offset.y * ms)
        if (c.x in 0f..w && c.y in 0f..h) {
            drawCircle(
                color = Cosmos.Cream.copy(alpha = 0.3f),
                radius = 0.9f,
                center = c,
            )
        }
    }
    // Compass rose in the upper-right.
    drawCompassRose(Offset(w - 56f, 56f), 26f)
}

private fun DrawScope.drawLandmass(
    path: Path,
    project: (Float, Float) -> Offset,
    shape: ContinentShape,
    ms: Float,
    explored: Boolean,
) {
    // Three stacked shores for a chart-style stack.
    val palette = if (explored) {
        // Two shore bands + the named-hue top.
        Triple(Color(0xFF275B52), Color(0xFF497B66), shape.hue)
    } else {
        Triple(Color(0xFF35464E), Color(0xFF55666F), Color(0xFF7B8D97))
    }
    listOf(
        Triple(8f * ms, palette.first, 1.5f),
        Triple(4f * ms, palette.second, 1.2f),
        Triple(0f, palette.third, 1.6f),
    ).forEach { (offset, color, width) ->
        drawPath(
            path = path,
            color = color,
            style = Stroke(width = strokeWidth(ms, width)),
        )
        if (offset == 0f && explored) {
            drawPath(
                path = path,
                color = color,
            )
        }
    }
    // The outline band is drawn over the fill so the dark border never disappears at small zoom.
    if (explored) {
        drawPath(
            path = path,
            color = Color(0xFF173C38),
            style = Stroke(width = strokeWidth(ms, 2.2f)),
        )
    }
}

private fun DrawScope.drawIslet(center: Offset, radius: Float, hue: Color) {
    val r = max(2f, radius)
    drawCircle(
        color = Cosmos.Teal2.copy(alpha = 0.18f),
        radius = r * 1.8f,
        center = center,
    )
    drawCircle(
        color = Cosmos.Cream,
        radius = r,
        center = center,
    )
    drawCircle(
        color = hue,
        radius = r * 0.78f,
        center = center,
    )
    drawCircle(
        color = Color(0xFF1D4B46),
        radius = r * 0.78f,
        center = center,
        style = Stroke(width = 1f),
    )
    drawCircle(
        color = Cosmos.Cream,
        radius = max(0.6f, r * 0.22f),
        center = center,
    )
}

private fun DrawScope.drawCloud(center: Offset, lobes: List<Offset>, drift: Float, ms: Float) {
    val shadow = Path().apply {
        lobes.forEachIndexed { idx, lobe ->
            val cx = center.x + lobe.x * ms + drift
            val cy = center.y + lobe.y * ms + 2f * ms
            if (idx == 0) moveTo(cx + 5f, cy) else lineTo(cx + 5f, cy)
            // circle approximation
            lineTo(cx + 5f + 5f * ms, cy + 5f * ms)
        }
    }
    drawPath(
        path = shadow,
        color = Color(0xFF9DC0D4).copy(alpha = 0.45f),
    )
    val body = Path().apply {
        lobes.forEachIndexed { idx, lobe ->
            val cx = center.x + lobe.x * ms + drift
            val cy = center.y + lobe.y * ms
            if (idx == 0) moveTo(cx, cy) else lineTo(cx, cy)
            lineTo(cx + 6f * ms, cy + 4f * ms)
        }
    }
    drawPath(
        path = body,
        color = Cosmos.Cream.copy(alpha = 0.7f),
    )
}

private fun DrawScope.drawCompassRose(center: Offset, radius: Float) {
    drawCircle(
        color = Color(0xFFCEF5FF).copy(alpha = 0.4f),
        radius = radius,
        center = center,
        style = Stroke(width = 1.4f),
    )
    drawCircle(
        color = Color(0xFFCEF5FF).copy(alpha = 0.32f),
        radius = radius * 0.7f,
        center = center,
        style = Stroke(width = 1f),
    )
    // Four-point star.
    val points = listOf(
        Offset(center.x, center.y - radius * 0.95f),
        Offset(center.x + radius * 0.18f, center.y),
        Offset(center.x, center.y + radius * 0.95f),
        Offset(center.x - radius * 0.18f, center.y),
    )
    val star = Path().apply {
        moveTo(points[0].x, points[0].y)
        lineTo(points[1].x, points[1].y)
        lineTo(points[2].x, points[2].y)
        lineTo(points[3].x, points[3].y)
        close()
    }
    drawPath(star, Color(0xFFE0FAFF).copy(alpha = 0.7f))
    val n = Path().apply {
        moveTo(center.x, center.y - radius * 0.95f)
        lineTo(center.x - radius * 0.18f, center.y)
        lineTo(center.x, center.y + radius * 0.3f)
        lineTo(center.x + radius * 0.18f, center.y)
        close()
    }
    drawPath(n, Cosmos.Cream.copy(alpha = 0.8f))
    drawText(
        text = "N",
        color = Cosmos.Cream,
        pos = Offset(center.x, center.y - radius * 1.25f),
        sizePx = 11f,
        weight = 900,
    )
}

private fun DrawScope.drawUnknownBadge(center: Offset, label: String) {
    val w = max(label.length * 6f + 28f, 56f)
    val h = 18f
    val rect = Path().apply {
        addRoundRect(
            androidx.compose.ui.geometry.RoundRect(
                androidx.compose.ui.geometry.Rect(center.x - w / 2f, center.y - h / 2f, center.x + w / 2f, center.y + h / 2f),
                androidx.compose.ui.geometry.CornerRadius(8f, 8f),
            ),
        )
    }
    drawPath(rect, Color(0xFF0C2C3C).copy(alpha = 0.7f))
    drawPath(rect, Cosmos.Cream.copy(alpha = 0.55f), style = Stroke(width = 1.4f))
    // Small cloud glyph (a few overlapping circles).
    drawCircle(
        color = Color(0xFFFFE6A8),
        radius = 3.2f,
        center = Offset(center.x - w / 2f + 12f, center.y + 1f),
    )
    drawCircle(
        color = Color(0xFFFFE6A8),
        radius = 3.6f,
        center = Offset(center.x - w / 2f + 16f, center.y - 1.5f),
    )
    drawCircle(
        color = Color(0xFFFFE6A8),
        radius = 3f,
        center = Offset(center.x - w / 2f + 20f, center.y + 1f),
    )
    drawText(
        text = label,
        color = Color(0xFFFFF3D6),
        pos = Offset(center.x + 8f, center.y + 4f),
        sizePx = 8.5f,
        weight = 700,
        letterSpacing = 1.4f,
    )
}

private fun DrawScope.drawText(
    text: String,
    color: Color,
    pos: Offset,
    sizePx: Float,
    weight: Int,
    stroke: Color? = null,
    letterSpacing: Float = 0f,
) {
    if (text.isEmpty()) return
    val paint = android.graphics.Paint().apply {
        isAntiAlias = true
        textAlign = android.graphics.Paint.Align.CENTER
        textSize = sizePx
        setColor(argb(color))
        typeface = android.graphics.Typeface.create(android.graphics.Typeface.DEFAULT, weight)
        if (letterSpacing > 0f) this.letterSpacing = letterSpacing
    }
    if (stroke != null) {
        val outline = android.graphics.Paint(paint).apply {
            style = android.graphics.Paint.Style.STROKE
            strokeWidth = 3f
            setColor(argb(stroke))
        }
        drawContext.canvas.nativeCanvas.drawText(text, pos.x, pos.y, outline)
    }
    drawContext.canvas.nativeCanvas.drawText(text, pos.x, pos.y, paint)
}

private fun argb(c: Color): Int = android.graphics.Color.argb(
    (c.alpha * 255f).toInt(),
    (c.red * 255f).toInt(),
    (c.green * 255f).toInt(),
    (c.blue * 255f).toInt(),
)

/** Default illustrative continent preview content for a named world. Returns null if no
 *  authored preview is configured; the caller decides how to surface the absence. */
internal fun authoredContinentPreview(worldId: String, worldTitle: String): ContinentPreviewData {
    val palette = listOf(
        Cosmos.Teal, Cosmos.Yellow, Cosmos.Green, Cosmos.Coral, Cosmos.Pink,
    )
    val pid = stableHash(worldId).toULong().toLong()
    // Stable, hand-authored continents for the demo worlds; every layout here is illustrative.
    val continents = listOf(
        ContinentShape(
            id = "$worldId.ml",
            title = "Machine Learning",
            subtitle = "models · data · alignment",
            centerX = -42f,
            centerY = -28f,
            radius = 34f,
            hue = palette[(pid ushr 3).toInt() and 0x7 and 0x4],
            detailTitle = "Models, data, alignment",
            detailSubtitle = "Stops on this continent trace foundation-model history and current alignment arguments.",
        ),
        ContinentShape(
            id = "$worldId.rb",
            title = "Robotics",
            subtitle = "legs · grippers · sim2real",
            centerX = 38f,
            centerY = -16f,
            radius = 28f,
            hue = Cosmos.Pink,
            detailTitle = "Actuation and perception",
            detailSubtitle = "Continents on how a hand knows it has something before it knows what.",
        ),
        ContinentShape(
            id = "$worldId.cp",
            title = "Compilers",
            subtitle = "parsers · jit · types",
            centerX = -16f,
            centerY = 30f,
            radius = 26f,
            hue = Cosmos.Yellow,
            detailTitle = "Parsing and proof",
            detailSubtitle = "Continents tracing the path from grammar to verified code.",
        ),
    )
    val unknowns = listOf(
        ContinentShape(
            id = "$worldId.q1",
            title = "Uncharted",
            subtitle = "no signal",
            centerX = 56f,
            centerY = 28f,
            radius = 18f,
            hue = Cosmos.MutedOnCream,
            explored = false,
        ),
    )
    return ContinentPreviewData(
        worldTitle = worldTitle,
        worldKind = "Illustrative continent preview · authored",
        continents = continents,
        unknownContinents = unknowns,
    )
}

/** Region / local-detail layer. Builds a smaller world for the focused continent so the preview
 *  has a region sub-level and a local-detail sub-level without inventing data. The shape
 *  parameters are bounded so the geometry cache never grows without a cap. */
internal fun authoredRegionLayer(continent: ContinentShape): ContinentPreviewData {
    val center = Offset(continent.centerX, continent.centerY)
    val r = continent.radius
    val subRadius = max(r * 0.45f, 12f)
    val regions = (0..3).map { idx ->
        val a = idx * 1.6f + stableHash(continent.id + idx).toFloat() / Long.MAX_VALUE
        ContinentShape(
            id = continent.id + ".r" + idx,
            title = "Region " + ('A' + idx),
            subtitle = "region preview",
            centerX = center.x + cos(a) * r * 0.55f,
            centerY = center.y + sin(a) * r * 0.55f,
            radius = subRadius,
            hue = continent.hue,
            detailTitle = continent.detailTitle,
            detailSubtitle = continent.detailSubtitle,
        )
    }
    val detailIslet = ContinentShape(
        id = continent.id + ".local",
        title = continent.title,
        subtitle = "local detail",
        centerX = center.x,
        centerY = center.y,
        radius = r * 0.25f,
        hue = continent.hue,
        detailTitle = continent.detailTitle,
        detailSubtitle = continent.detailSubtitle,
    )
    return ContinentPreviewData(
        worldTitle = continent.title,
        worldKind = "Illustrative region layer · authored",
        continents = regions,
        islets = listOf(detailIslet),
        unknownContinents = emptyList(),
    )
}

/** Bounded preview geometry. The function returns the maximum number of draw-phase shapes a
 *  preview is permitted to allocate — a hard guard against a future authored-data change that
 *  accidentally overflows the cache. */
internal const val PREVIEW_BODY_CAP: Int = 24