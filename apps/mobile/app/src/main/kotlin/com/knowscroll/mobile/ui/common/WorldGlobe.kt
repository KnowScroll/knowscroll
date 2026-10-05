package com.knowscroll.mobile.ui.common

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import com.knowscroll.mobile.ui.theme.Cosmos

/**
 * Decorative cartography, shared with Web. These shapes do not represent inferred interests,
 * mastery or personal growth: every path is hand-drawn illustration whose only purpose is to
 * make a marker on the system atlas read as a planet.
 *
 * The geometry (clip, latitudes, continents, clouds) is cached in [remember] blocks keyed on
 * the planet identity (the [variant] index), so redrawing the canvas during pan/pinch or zoom
 * never reallocates paths. The drawing itself happens inside the [Canvas] draw lambda, leaving
 * the surrounding composables to recompose only when the camera changes.
 */
@Composable
fun WorldGlobe(modifier: Modifier = Modifier, variant: Int = 0) {
    val coral = variant % 2 != 0
    // Normalized, immutable drawing geometry is retained while camera transforms change.
    // No geographic meaning is encoded by these illustrative paths.
    val clip = remember(variant) {
        Path().apply { addOval(androidx.compose.ui.geometry.Rect(11f, 11f, 189f, 189f)) }
    }
    val latitudes = remember(variant) {
        listOf(45f, 73f, 101f, 129f, 157f).map { y ->
            Path().apply {
                moveTo(0f, y)
                quadraticTo(100f, y + 26f, 200f, y)
            }
        }
    }
    val continents = remember(variant) {
        val points =
            listOf(
                listOf(22f, 49f, 47f, 36f, 74f, 42f, 86f, 60f, 76f, 75f, 52f, 79f, 35f, 66f),
                listOf(113f, 30f, 134f, 27f, 153f, 44f, 149f, 60f, 129f, 69f, 112f, 56f),
                listOf(
                    104f,
                    92f,
                    132f,
                    82f,
                    157f,
                    102f,
                    147f,
                    130f,
                    157f,
                    148f,
                    141f,
                    177f,
                    110f,
                    166f,
                    99f,
                    145f,
                    108f,
                    123f,
                    94f,
                    108f,
                ),
                listOf(18f, 113f, 43f, 110f, 62f, 131f, 54f, 156f, 34f, 168f, 15f, 145f),
                listOf(77f, 103f, 85f, 112f, 82f, 127f, 72f, 119f),
            )
        points.map { points ->
            Path().apply {
                moveTo(points[0], points[1])
                for (i in 2 until points.size step 2) lineTo(points[i], points[i + 1])
                close()
            }
        }
    }
    val clouds = remember(variant) {
        Path().apply {
            moveTo(20f, 85f)
            quadraticTo(65f, 62f, 113f, 77f)
            moveTo(99f, 153f)
            quadraticTo(145f, 165f, 185f, 134f)
        }
    }
    val surface =
        remember(coral) {
            Brush.radialGradient(
                listOf(
                    if (coral) Color(0xFFD99D7E) else Color(0xFF438A90),
                    if (coral) Color(0xFF735653) else Cosmos.Sea,
                    Cosmos.Dark,
                ),
                center = Offset(62f, 55f),
                radius = 165f,
            )
        }
    val shade = remember {
        Brush.radialGradient(
            .35f to Cosmos.Dark.copy(alpha = 0f),
            1f to Cosmos.Dark.copy(alpha = .8f),
            center = Offset(62f, 55f),
            radius = 165f,
        )
    }
    Canvas(modifier) {
        val scale = size.minDimension / 200f
        withTransform({
            translate((size.width - size.minDimension) / 2f, (size.height - size.minDimension) / 2f)
            scale(scale, scale, pivot = Offset.Zero)
        }) {
            val center = Offset(100f, 100f)
            drawCircle(Cosmos.Teal2.copy(alpha = .12f), 96f, center, style = Stroke(.8f))
            drawCircle(surface, 89f, center)
            clipPath(clip) {
                for (rx in listOf(28f, 55f, 80f)) drawOval(
                    Cosmos.Cream.copy(alpha = .13f),
                    Offset(100f - rx, 11f),
                    Size(rx * 2, 178f),
                    style = Stroke(.65f),
                )
                latitudes.forEach { latitude ->
                    drawPath(latitude, Cosmos.Cream.copy(alpha = .13f), style = Stroke(.65f))
                }
                withTransform({ if (coral) rotate(130f, center) }) {
                    continents.forEach { path ->
                        drawPath(path, if (coral) Color(0xFFE5BC92) else Color(0xFF83BEB4))
                        drawPath(path, Cosmos.Deep, style = Stroke(3f))
                    }
                }
                drawCircle(shade, 89f, center)
                drawPath(clouds, Cosmos.Cream.copy(alpha = .12f), style = Stroke(5f))
            }
            drawCircle(Cosmos.Teal2.copy(alpha = .35f), 89f, center, style = Stroke(.8f))
        }
    }
}

/**
 * Earth-tone variant for the system-level scene. Same drawing grammar as [WorldGlobe] but with
 * a teal ocean radial fill and cream continents, so a planet on the elliptic orbits reads as
 * a small world instead of repeating the marker globe style. Cache keys track [variant] for the
 * same draw-phase reason as [WorldGlobe].
 */
@Composable
fun EarthLikePlanet(modifier: Modifier = Modifier, variant: Int = 0) {
    val palette = listOf(
        Triple(Color(0xFF9EE5DC), Cosmos.Sea, Cosmos.Dark),
        Triple(Color(0xFFFFD6A0), Color(0xFFD58454), Cosmos.Sea2),
        Triple(Color(0xFFB7E2B5), Color(0xFF2F8A4D), Cosmos.Sea2),
    )
    val (light, mid, dark) = palette[variant % palette.size]
    val ringPath = remember(variant) {
        Path().apply { addOval(androidx.compose.ui.geometry.Rect(0f, 0f, 200f, 200f)) }
    }
    val continents = remember(variant) {
        val raw =
            listOf(
                listOf(34f, 56f, 62f, 42f, 88f, 60f, 70f, 86f, 40f, 78f),
                listOf(108f, 38f, 138f, 30f, 162f, 56f, 152f, 80f, 124f, 70f),
                listOf(46f, 116f, 78f, 110f, 96f, 138f, 70f, 158f, 30f, 144f),
                listOf(118f, 102f, 148f, 100f, 170f, 124f, 156f, 158f, 132f, 142f),
            )
        raw.map { points ->
            Path().apply {
                moveTo(points[0], points[1])
                for (i in 2 until points.size step 2) lineTo(points[i], points[i + 1])
                close()
            }
        }
    }
    Canvas(modifier) {
        val scale = size.minDimension / 200f
        withTransform({
            translate((size.width - size.minDimension) / 2f, (size.height - size.minDimension) / 2f)
            scale(scale, scale, pivot = Offset.Zero)
        }) {
            val center = Offset(100f, 100f)
            drawCircle(
                brush = Brush.radialGradient(
                    colorStops = arrayOf(
                        0f to light,
                        0.55f to mid,
                        1f to dark,
                    ),
                    center = Offset(center.x - 40f, center.y - 40f),
                    radius = 165f,
                ),
                radius = 96f,
                center = center,
            )
            drawCircle(Cosmos.Teal2.copy(alpha = 0.16f), 96f, center, style = Stroke(1f))
            clipPath(ringPath) {
                continents.forEach { path ->
                    drawPath(path, Color(0xFFFFE6A8))
                    drawPath(path, Cosmos.Deep, style = Stroke(2f))
                }
                drawCircle(
                    brush = Brush.radialGradient(
                        colorStops = arrayOf(
                            0.55f to Color.Transparent,
                            1f to Color(0xFF021122).copy(alpha = 0.55f),
                        ),
                        center = Offset(center.x - 40f, center.y - 40f),
                        radius = 165f,
                    ),
                    radius = 96f,
                    center = center,
                )
            }
            drawCircle(Cosmos.Teal2.copy(alpha = 0.35f), 96f, center, style = Stroke(1f))
        }
    }
}