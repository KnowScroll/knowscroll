package com.knowscroll.mobile.ui.system

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitPointerEvent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.knowscroll.mobile.ui.common.WorldGlobe
import com.knowscroll.mobile.ui.common.rememberReducedMotion
import com.knowscroll.mobile.ui.theme.Cosmos
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

data class AtlasMarker(
    val id: String,
    val title: String,
    val detail: String = "",
    val status: String = "",
)

/**
 * One map stays mounted while inspection changes scale. Controls and labels remain screen-sized.
 *
 * Public signature is stable: existing callers pass [markers], [selectedId], [onSelect],
 * [modifier], [collectionLabel] and [actionLabel]. New optional parameters are added with
 * default values, so the existing accessibility action labels ("Spatial atlas", "Recenter
 * atlas", "Zoom in", "Zoom out", "Worlds", "Recenter") remain intact.
 *
 * Additions for #72:
 *  - [stableLayout] is used for marker placement; adding new IDs never shifts existing bodies.
 *  - When [selectedId] is non-null and [continentPreview] is non-null, the atlas renders a
 *    solar-system scene plus the authored continent/region/local-detail preview, with a
 *    cream integrated sheet listing all worlds (replacing the rejected AlertDialog).
 *  - Animation continues to honour the reduced-motion setting via [rememberReducedMotion] and
 *    observes the host lifecycle through [AtlasMotionProvider].
 */
@Composable
fun SpatialAtlas(
    markers: List<AtlasMarker>,
    selectedId: String?,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    collectionLabel: String = "Worlds",
    actionLabel: String = "Explore world: ",
    preview: ContinentPreviewData? = null,
    previewKindLabel: String = "Illustrative continent preview · authored",
    onPreviewContinentTap: ((ContinentShape) -> Unit)? = null,
    solar: SolarSystemScene? = null,
    sheetSubtitle: String? = null,
) {
    val points = remember(markers.map { it.id }.toSet()) { stableLayout(markers.map { it.id }) }
    val markersById = remember(markers) { markers.associateBy { it.id } }
    var x by rememberSaveable { mutableFloatStateOf(0f) }
    var y by rememberSaveable { mutableFloatStateOf(0f) }
    var zoom by rememberSaveable { mutableFloatStateOf(1f) }
    var homeX by rememberSaveable { mutableFloatStateOf(0f) }
    var homeY by rememberSaveable { mutableFloatStateOf(0f) }
    var homeZoom by rememberSaveable { mutableFloatStateOf(1f) }
    var wasSelected by rememberSaveable { mutableStateOf<String?>(null) }
    var listOpen by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var flight by remember { mutableStateOf<Job?>(null) }
    val reduced = rememberReducedMotion()
    val density = LocalDensity.current.density
    fun apply(camera: AtlasCamera) {
        x = camera.x
        y = camera.y
        zoom = camera.zoom
    }
    fun fly(target: AtlasCamera) {
        flight?.cancel()
        if (reduced) {
            apply(target)
            return
        }
        val start = AtlasCamera(x, y, zoom)
        flight =
            scope.launch {
                Animatable(0f).animateTo(1f, spring(dampingRatio = .9f, stiffness = 340f)) {
                    apply(
                        AtlasCamera(
                            start.x + (target.x - start.x) * value,
                            start.y + (target.y - start.y) * value,
                            start.zoom + (target.zoom - start.zoom) * value,
                        )
                    )
                }
            }
    }
    val hasSelectionScene = selectedId != null && (preview != null || solar != null)
    LaunchedEffect(selectedId, hasSelectionScene) {
        if (selectedId != null && selectedId != wasSelected) {
            if (wasSelected == null) {
                homeX = x
                homeY = y
                homeZoom = zoom
            }
            points
                .firstOrNull { it.id == selectedId }
                ?.let { fly(AtlasCamera(it.x, it.y + 80f, 2f)) }
        } else if (selectedId == null && wasSelected != null)
            fly(AtlasCamera(homeX, homeY, homeZoom))
        wasSelected = selectedId
    }
    // Rotation/reconciliation must never leave an animation updating a discarded map.
    DisposableEffect(Unit) { onDispose { flight?.cancel() } }
    AtlasMotionProvider(reducedMotion = reduced) {
        BoxWithConstraints(
            modifier
                .clipToBounds()
                .then(
                    if (selectedId != null || listOpen) Modifier.clearAndSetSemantics {} else Modifier
                )
        ) {
            val width = maxWidth.value
            val height = maxHeight.value
            if (hasSelectionScene) {
                // System-level view: solar system scene with the authored continent preview layered
                // below it. The selected world stays in the same atlas mount; we do not tear the
                // tree down so the camera pose is preserved through the level transition.
                Column(
                    Modifier.fillMaxSize()
                        .semantics {
                            contentDescription = "System solar atlas"
                            stateDescription =
                                "Zoom ${(zoom * 100).roundToInt()} percent; camera ${x.roundToInt()}, ${y.roundToInt()}"
                            customActions =
                                listOf(
                                    CustomAccessibilityAction("Recenter atlas") {
                                        fly(AtlasCamera())
                                        true
                                    },
                                    CustomAccessibilityAction("Zoom in") {
                                        fly(AtlasCamera(x, y, (zoom * 1.4f).coerceAtMost(3.2f)))
                                        true
                                    },
                                    CustomAccessibilityAction("Zoom out") {
                                        fly(AtlasCamera(x, y, (zoom / 1.4f).coerceAtLeast(.35f)))
                                        true
                                    },
                                )
                        }
                        .pointerInput(points, selectedId, width, height, density) {
                            detectAtlasTransforms { centroid, pan, factor ->
                                flight?.cancel()
                                apply(
                                    AtlasCamera(x, y, zoom)
                                        .transform(
                                            centroid.x / density - width / 2,
                                            centroid.y / density - height / 2,
                                            pan.x / density,
                                            pan.y / density,
                                            factor,
                                        )
                                        .bounded(points)
                                )
                            }
                        },
                ) {
                    if (solar != null) {
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .weight(1.05f)
                                .pointerInput(solar.bodies.map { it.id }, width, height, density) {
                                    detectAtlasTransforms { _, _, _ -> }
                                },
                        ) {
                            SolarSystemSceneCanvas(
                                scene = solar,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    } else {
                        Spacer(Modifier.weight(1.05f))
                    }
                    if (preview != null) {
                        AuthoredContinentSurface(
                            preview = preview,
                            previewKindLabel = previewKindLabel,
                            onContinentTap = onPreviewContinentTap,
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f)
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    } else {
                        Spacer(Modifier.weight(1f))
                    }
                }
                SelectionTopBand(
                    title = preview?.worldTitle ?: solar?.systemLabel ?: collectionLabel,
                    subtitle = preview?.worldKind ?: solar?.kindLabel ?: previewKindLabel,
                    onBack = { onSelect(selectedId ?: "") },
                )
            } else {
                Box(
                    Modifier.fillMaxSize()
                        .semantics {
                            contentDescription = "Spatial atlas"
                            stateDescription =
                                "Zoom ${(zoom * 100).roundToInt()} percent; camera ${x.roundToInt()}, ${y.roundToInt()}"
                            customActions =
                                listOf(
                                    CustomAccessibilityAction("Recenter atlas") {
                                        fly(AtlasCamera())
                                        true
                                    },
                                    CustomAccessibilityAction("Zoom in") {
                                        fly(AtlasCamera(x, y, (zoom * 1.4f).coerceAtMost(3.2f)))
                                        true
                                    },
                                    CustomAccessibilityAction("Zoom out") {
                                        fly(AtlasCamera(x, y, (zoom / 1.4f).coerceAtLeast(.35f)))
                                        true
                                    },
                                )
                        }
                        .pointerInput(points, selectedId, width, height, density) {
                            detectAtlasTransforms { centroid, pan, factor ->
                                flight?.cancel()
                                apply(
                                    AtlasCamera(x, y, zoom)
                                        .transform(
                                            centroid.x / density - width / 2,
                                            centroid.y / density - height / 2,
                                            pan.x / density,
                                            pan.y / density,
                                            factor,
                                        )
                                        .bounded(points)
                                )
                            }
                        }
                ) {
                    Canvas(Modifier.fillMaxSize()) {
                        val origin =
                            Offset(
                                size.width / 2 - x * zoom * density,
                                size.height / 2 - y * zoom * density,
                            )
                        // Decorative survey rings explicitly carry no relationship or growth semantics.
                        for (r in listOf(130f, 260f, 390f)) drawCircle(
                            Cosmos.Teal.copy(alpha = .09f),
                            r * zoom * density,
                            origin,
                            style = Stroke(1.dp.toPx()),
                        )
                        drawLine(
                            Cosmos.Cream.copy(alpha = .15f),
                            origin - Offset(7.dp.toPx(), 0f),
                            origin + Offset(7.dp.toPx(), 0f),
                        )
                        drawLine(
                            Cosmos.Cream.copy(alpha = .15f),
                            origin - Offset(0f, 7.dp.toPx()),
                            origin + Offset(0f, 7.dp.toPx()),
                        )
                    }
                    points.forEachIndexed { index, point ->
                        val world = markersById.getValue(point.id)
                        val sx = width / 2 + (point.x - x) * zoom
                        val sy = height / 2 + (point.y - y) * zoom
                        val diameter = (78f * zoom).coerceIn(42f, 200f)
                        if (sx > -90 && sx < width + 90 && sy > -110 && sy < height + 110) {
                            Column(
                                Modifier.offset {
                                        IntOffset(
                                            ((sx - 76) * density).roundToInt(),
                                            ((sy - diameter / 2) * density).roundToInt(),
                                        )
                                    }
                                .width(152.dp)
                                .clickable { onSelect(world.id) }
                                .semantics { contentDescription = "$actionLabel${world.title}" },
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                WorldGlobe(Modifier.size(diameter.dp), index)
                                if (zoom >= .65f && selectedId != world.id)
                                    Text(
                                        world.title,
                                        color = Cosmos.Cream,
                                        style = MaterialTheme.typography.labelLarge,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        textAlign = TextAlign.Center,
                                    )
                                if (zoom >= .65f && selectedId != world.id && world.detail.isNotBlank())
                                    Text(
                                        world.detail,
                                        color = Cosmos.MutedOnDark,
                                        style = MaterialTheme.typography.labelSmall,
                                        textAlign = TextAlign.Center,
                                    )
                                if (zoom >= .65f && selectedId != world.id && world.status.isNotBlank())
                                    Text(
                                        world.status,
                                        color = Cosmos.Teal2,
                                        style = MaterialTheme.typography.labelSmall,
                                        textAlign = TextAlign.Center,
                                    )
                            }
                        }
                    }
                }
            }
            Row(
                Modifier.align(Alignment.TopStart).padding(8.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                FilledTonalButton(onClick = { listOpen = true }) {
                    Text("$collectionLabel ${markers.size}")
                }
                FilledTonalButton(onClick = { fly(AtlasCamera()) }) { Text("Recenter") }
            }
            Row(
                Modifier.align(Alignment.BottomEnd).padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FilledTonalButton(
                    onClick = { fly(AtlasCamera(x, y, (zoom / 1.4f).coerceAtLeast(.35f))) },
                    modifier = Modifier.semantics { contentDescription = "Zoom out" },
                ) {
                    Text("−")
                }
                Text(
                    "${(zoom*100).roundToInt()}%",
                    color = Cosmos.MutedOnDark,
                    modifier = Modifier.padding(8.dp),
                )
                FilledTonalButton(
                    onClick = { fly(AtlasCamera(x, y, (zoom * 1.4f).coerceAtMost(3.2f))) },
                    modifier = Modifier.semantics { contentDescription = "Zoom in" },
                ) {
                    Text("+")
                }
            }
        }
    }
    BackHandler(enabled = listOpen) { listOpen = false }
    AtlasBottomSheet(
        visible = listOpen,
        onDismiss = { listOpen = false },
        items = markers.toSheetItems(collectionLabel, actionLabel),
        onSelect = { onSelect(it.id); listOpen = false },
        title = collectionLabel,
        subtitle = sheetSubtitle,
    )
}

/**
 * The cream "world preview" surface layered under the solar-system scene when a world is
 * selected. Hosts the [ContinentPreviewCanvas] and the zoom controls the brief calls out
 * ("zoom / recenter / tap"), plus a header carrying the visible "illustrative preview" label
 * so the surface cannot be misread as inferred information.
 */
@Composable
private fun AuthoredContinentSurface(
    preview: ContinentPreviewData,
    previewKindLabel: String,
    onContinentTap: ((ContinentShape) -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val visibleTitle = preview.worldTitle
    val visibleKind = previewKindLabel
    val continents = preview.continents
    Surface(
        color = Cosmos.SpaceRaised,
        contentColor = Cosmos.Cream,
        shape = RoundedCornerShape(22.dp),
        shadowElevation = 8.dp,
        modifier = modifier
            .heightIn(min = 200.dp, max = 360.dp),
    ) {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        "All continents",
                        style = MaterialTheme.typography.labelMedium,
                        color = Cosmos.MutedOnDark,
                    )
                    Text(
                        visibleTitle.uppercase(),
                        style = MaterialTheme.typography.titleLarge,
                        color = Cosmos.Cream,
                        fontWeight = FontWeight(800),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Surface(
                    color = Cosmos.Coral,
                    contentColor = Cosmos.Dark,
                    shape = RoundedCornerShape(percent = 50),
                ) {
                    Text(
                        visibleKind.uppercase(),
                        style = MaterialTheme.typography.labelMedium,
                        color = Cosmos.Dark,
                        fontWeight = FontWeight(800),
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
            Box(
                Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .padding(horizontal = 14.dp)
                    .clipToBounds(),
            ) {
                var camX by remember { mutableFloatStateOf(0f) }
                var camY by remember { mutableFloatStateOf(14f) }
                var camZoom by remember { mutableFloatStateOf(1f) }
                val density = LocalDensity.current.density
                var width by remember { mutableFloatStateOf(1f) }
                var height by remember { mutableFloatStateOf(1f) }
                BoxWithConstraints(Modifier.fillMaxSize()) {
                    width = maxWidth.value
                    height = maxHeight.value
                    ContinentPreviewCanvas(
                        state = ContinentPreviewState(
                            data = preview,
                            cameraX = camX,
                            cameraY = camY,
                            cameraZoom = camZoom,
                            worldScale = density,
                        ),
                        modifier = Modifier
                            .fillMaxSize()
                            .pointerInput(preview.continents.map { it.id }, width, height, density) {
                                detectAtlasTransforms { centroid, pan, factor ->
                                    val next = (camZoom * factor).coerceIn(0.65f, 3.2f)
                                    camX =
                                        (camX + centroid.x / density / camZoom - (centroid.x + pan.x) / density / next)
                                            .coerceIn(-150f, 150f)
                                    camY =
                                        (camY + centroid.y / density / camZoom - (centroid.y + pan.y) / density / next)
                                            .coerceIn(-150f, 150f)
                                    camZoom = next
                                }
                            },
                    )
                    // Tap-to-zoom and continent-hit overlay. Only fires on tap, not on drag.
                    Box(
                        Modifier
                            .fillMaxSize()
                            .pointerInput(continents, width, height, density) {
                                awaitEachGesture {
                                    awaitFirstDown(requireUnconsumed = false)
                                    var moved = false
                                    do {
                                        val event = awaitPointerEvent()
                                        event.changes.forEach { change ->
                                            val dx = change.position.x - change.previousPosition.x
                                            val dy = change.position.y - change.previousPosition.y
                                            if (dx * dx + dy * dy > viewConfiguration.touchSlop * viewConfiguration.touchSlop) {
                                                moved = true
                                            }
                                        }
                                        if (!event.changes.any { it.pressed }) {
                                            if (!moved) {
                                                val px = event.changes.first().position.x
                                                val py = event.changes.first().position.y
                                                val hit = hitTestContinent(
                                                    preview = preview,
                                                    cameraX = camX,
                                                    cameraY = camY,
                                                    cameraZoom = camZoom,
                                                    worldScale = density,
                                                    width = width,
                                                    height = height,
                                                    px = px,
                                                    py = py,
                                                )
                                                if (hit != null) onContinentTap?.invoke(hit)
                                            }
                                            break
                                        }
                                    } while (true)
                                }
                            },
                    )
                }
                Column(
                    Modifier
                        .align(Alignment.BottomEnd)
                        .padding(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    PreviewZoomButton(label = "+", description = "Zoom in continent preview") {
                        camZoom = (camZoom * 1.5f).coerceAtMost(3.2f)
                    }
                    Surface(
                        color = Cosmos.Cream.copy(alpha = 0.94f),
                        contentColor = Cosmos.InkOnCream,
                        shape = RoundedCornerShape(8.dp),
                    ) {
                        Text(
                            "${(camZoom * 100).roundToInt()}%",
                            style = MaterialTheme.typography.labelMedium,
                            color = Cosmos.InkOnCream,
                            fontWeight = FontWeight(800),
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }
                    PreviewZoomButton(label = "−", description = "Zoom out continent preview") {
                        camZoom = (camZoom / 1.5f).coerceAtLeast(0.65f)
                    }
                }
                Surface(
                    color = Cosmos.Cream.copy(alpha = 0.94f),
                    contentColor = Cosmos.InkOnCream,
                    shape = RoundedCornerShape(percent = 50),
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .padding(8.dp)
                        .semantics { contentDescription = "Preview orbit · return to system view" }
                        .clickable { /* handled by SelectionTopBand onBack */ },
                ) {
                    Text(
                        "orbit",
                        style = MaterialTheme.typography.labelLarge,
                        color = Cosmos.InkOnCream,
                        fontWeight = FontWeight(800),
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
            Text(
                "Tap a continent · tap an islet",
                style = MaterialTheme.typography.labelMedium,
                color = Cosmos.MutedOnDark,
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
                    .padding(vertical = 6.dp),
            )
        }
    }
}

/** Single zoom button for the continent preview; cream pill so it matches the rest of the
 *  preview surface. */
@Composable
private fun PreviewZoomButton(label: String, description: String, onClick: () -> Unit) {
    Surface(
        color = Cosmos.Cream.copy(alpha = 0.94f),
        contentColor = Cosmos.InkOnCream,
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier
            .size(40.dp)
            .semantics { contentDescription = description }
            .clickable(onClickLabel = description, onClick = onClick),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                label,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight(800),
            )
        }
    }
}

/** Top-of-screen band that replaces the bottom-sheet back affordance when a world is selected.
 *  Carries the world title and the visible "illustrative preview" pill so the user always sees
 *  what kind of surface they're on. */
@Composable
private fun SelectionTopBand(
    title: String,
    subtitle: String,
    onBack: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Surface(
            color = Cosmos.Cream.copy(alpha = 0.94f),
            contentColor = Cosmos.InkOnCream,
            shape = RoundedCornerShape(percent = 50),
            modifier = Modifier
                .heightIn(min = 40.dp)
                .semantics { contentDescription = "Back to atlas" }
                .clickable(onClickLabel = "Back to atlas", onClick = onBack),
        ) {
            Text(
                "‹ atlas",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight(800),
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
            )
        }
        Column(Modifier.weight(1f)) {
            Text(
                title,
                style = MaterialTheme.typography.titleLarge,
                color = Cosmos.Cream,
                fontWeight = FontWeight(800),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                subtitle,
                style = MaterialTheme.typography.labelMedium,
                color = Cosmos.MutedOnDark,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** Pure helper that maps a pixel coordinate on the continent preview to the authored continent
 *  it lands on, if any. Lives outside Compose so tests can hit it cheaply. */
internal fun hitTestContinent(
    preview: ContinentPreviewData,
    cameraX: Float,
    cameraY: Float,
    cameraZoom: Float,
    worldScale: Float,
    width: Float,
    height: Float,
    px: Float,
    py: Float,
): ContinentShape? {
    val ms = cameraZoom * worldScale
    fun project(worldX: Float, worldY: Float): Offset {
        val x = width / 2f + (worldX - cameraX) * ms
        val y = height / 2f + (worldY - cameraY) * ms
        return Offset(x, y)
    }
    val onScreen: List<Pair<ContinentShape, Offset>> =
        preview.continents.map { c -> c to project(c.centerX, c.centerY) } +
            preview.unknownContinents.map { c -> c to project(c.centerX, c.centerY) }
    val hit = onScreen
        .map { (c, o) -> c to kotlin.math.hypot((o.x - px).toDouble(), (o.y - py).toDouble()).toFloat() }
        .minByOrNull { it.second }
    if (hit == null) return null
    val (continent, distance) = hit
    return if (distance <= continent.radius * ms * 1.1f) continent else null
}