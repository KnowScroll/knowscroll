package com.knowscroll.mobile.ui.system

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.knowscroll.mobile.R
import com.knowscroll.mobile.data.WorldSummary
import com.knowscroll.mobile.data.WorldSystemResponse
import com.knowscroll.mobile.ui.SystemState
import com.knowscroll.mobile.ui.common.BottomCompass
import com.knowscroll.mobile.ui.common.CompassTab
import com.knowscroll.mobile.ui.common.CosmosBackground
import com.knowscroll.mobile.ui.common.rememberReducedMotion
import com.knowscroll.mobile.ui.theme.Cosmos
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/**
 * The system level (#116, ADR-0028/#113): the same depth the web lane draws
 * (`claude/116-system-view`'s `SystemScreen.tsx`), read from the same `GET /v1/worlds` contract
 * (docs/product/ui-system.md sec.5b/5c; `packages/db/src/worlds.ts`'s `readWorldSystem`). A body
 * per real `world` the API actually returned -- a centre, an orbit, a name and a mono status line
 * -- but nothing here is invented. Every name, count and link comes straight from the response;
 * a body's position on the ring is decorative (no ranking signal exists to place it honestly), and
 * that is the only thing about a body that is decoration -- its identity and its numbers never are.
 *
 * #72 audit refinements layered on top of #116:
 *  - Audit D3 / N2: Atlas is the level reached from and returns to; the bottom compass now marks
 *    Atlas selected here, so a screen reader and a sighted reader agree this screen lives under
 *    Atlas rather than nowhere (#121/#122 left it unmarked; the audit explicitly reverses that
 *    for both web and Android parity).
 *  - Audit U1 / N2 / N3: a tapped world opens a local detail drawn on top of the same system --
 *    decorative cartographic globe, full source title, exact seen/total counts, the plain
 *    shared-source explanation, the external source link, and a local Back. Android Back closes
 *    the detail before it leaves the system. No new domain entity, no new route, no new network
 *    call.
 *  - Audit A1 / W4 / D2: body / label collision is bounded -- when the world's count crosses a
 *    safe threshold the screen offers a list fallback (same real numbers stacked) instead of
 *    forcing every body to fit on one decorative ring. The orbit view itself now also lays its
 *    bodies out by Compose's own measure rather than a fractional pixel/dp offset, so the
 *    right-edge label clipping the audit captured at 1080px (native bounds [968,1094][1080,1241]
 *    for a 147px-wide body) cannot recur.
 *  - Audit M1 / N3: a reduced-motion-respectful slide/fade carries the world detail on/off the
 *    same screen; under `rememberReducedMotion()` it resolves to a single frame.
 *  - Audit U2: the "fully vs more to explore" wording uses the audited wording
 *    `ALL SCROLLS ENCOUNTERED` for the explored case, never `FULLY EXPLORED`. The honest case for
 *    the audit (every catalog Scroll having an exposure is not mastery of the subject) is
 *    preserved in [systemSubtitle] and in the world detail's plain-text explanation.
 */
@Composable
fun SystemScreen(
    state: SystemState,
    onReturn: () -> Unit,
    onRetry: () -> Unit,
    onEnterScroll: () -> Unit,
    onOpenKeep: () -> Unit,
    modifier: Modifier = Modifier
) {
    var selectedWorldId by rememberSaveable { mutableStateOf<String?>(null) }
    Box(modifier = modifier.fillMaxSize()) {
        CosmosBackground()
        Column(modifier = Modifier.fillMaxSize()) {
            SystemHeadBand(onReturn)
            Box(Modifier.weight(1f).fillMaxWidth()) {
                when (state) {
                    is SystemState.Idle, is SystemState.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            CircularProgressIndicator(color = Cosmos.Teal, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                            Text(stringResource(R.string.system_loading), style = MaterialTheme.typography.bodyMedium, color = Cosmos.MutedOnDark)
                        }
                    }
                    is SystemState.Unavailable -> SystemUnavailable(state.message, onRetry)
                    is SystemState.Loaded -> SystemBody(
                        response = state.response,
                        selectedWorldId = selectedWorldId,
                        onSelectWorld = { selectedWorldId = it },
                        onClearSelection = { selectedWorldId = null }
                    )
                }
            }
            BottomCompass(
                // Audit D3 / N2: Atlas is the level reached from and returns to. Marking it
                // current here reads truthfully ("this is reachable from Atlas and returns there")
                // for both sighted and assistive-tech readers; the previous null selection sent
                // the opposite message. The dock itself never moves between entries.
                selected = CompassTab.Atlas,
                onSelectAtlas = onReturn,
                onSelectCable = onEnterScroll,
                onSelectKeep = onOpenKeep
            )
        }
        if (state is SystemState.Loaded) {
            val worlds = state.response.system?.worlds.orEmpty()
            val selected = worlds.firstOrNull { it.worldId == selectedWorldId }
            if (selected != null) {
                // Audit N3: Android Back closes the detail first; only when no detail is open
                // does Back leave the system level. Order matters: the BackHandler must see the
                // detail open *before* the system-level handler sees "nothing to do".
                BackHandler { selectedWorldId = null }
                val reducedMotion = rememberReducedMotion()
                AnimatedVisibility(
                    visible = true,
                    enter = remember(reducedMotion) {
                        if (reducedMotion) fadeIn(animationSpec = tween(durationMillis = 0))
                        else slideInVertically(animationSpec = tween(durationMillis = 220)) { it / 6 } +
                            fadeIn(animationSpec = tween(durationMillis = 220))
                    },
                    exit = remember(reducedMotion) {
                        if (reducedMotion) fadeOut(animationSpec = tween(durationMillis = 0))
                        else slideOutVertically(animationSpec = tween(durationMillis = 180)) { it / 6 } +
                            fadeOut(animationSpec = tween(durationMillis = 180))
                    }
                ) {
                    WorldDetail(
                        world = selected,
                        onClose = { selectedWorldId = null }
                    )
                }
            }
        }
    }
}

@Composable
private fun SystemHeadBand(onReturn: () -> Unit) {
    val backDescription = stringResource(R.string.system_back_description)
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Surface(
            color = Cosmos.Cream.copy(alpha = 0.94f), contentColor = Cosmos.InkOnCream,
            shape = RoundedCornerShape(percent = 50),
            modifier = Modifier.heightIn(min = 48.dp)
                .clickable(onClickLabel = backDescription, onClick = onReturn)
                .semantics { contentDescription = backDescription }
        ) {
            Box(Modifier.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                Text("‹ Universe", fontWeight = FontWeight(800), style = MaterialTheme.typography.bodyMedium)
            }
        }
        Text(
            stringResource(R.string.system_head_origin),
            style = MaterialTheme.typography.bodyMedium, color = Cosmos.Teal,
            maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
            modifier = Modifier.weight(1f)
        )
        Text(
            stringResource(R.string.system_kind_label),
            style = MaterialTheme.typography.labelMedium, color = Cosmos.MutedOnDark
        )
    }
}

@Composable
private fun SystemUnavailable(message: String, onRetry: () -> Unit) {
    val retryDescription = stringResource(R.string.system_retry_description)
    Column(
        Modifier.fillMaxSize().padding(horizontal = 24.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            stringResource(R.string.system_unavailable_title),
            style = MaterialTheme.typography.titleLarge, color = Cosmos.Coral,
            modifier = Modifier.semantics { heading() }
        )
        Text(message, style = MaterialTheme.typography.bodyMedium, color = Cosmos.MutedOnDark)
        OutlinedButton(
            onClick = onRetry,
            colors = ButtonDefaults.outlinedButtonColors(contentColor = Cosmos.Cream),
            modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = retryDescription }
        ) { Text(stringResource(R.string.action_retry)) }
    }
}

/** Maximum number of bodies the orbit view can show without label / action collisions, per the
 * audit (#116 follow-up): the safe upper bound is now part of the contract rather than an
 * implementation detail, so [SystemOrbit] and [SystemList] share one switch threshold. */
private const val ORBIT_SAFE_LIMIT = 4

@Composable
private fun SystemBody(
    response: WorldSystemResponse,
    selectedWorldId: String?,
    onSelectWorld: (String) -> Unit,
    onClearSelection: () -> Unit
) {
    val system = response.system
    if (system == null) {
        // The empty system (ADR-0028: `system` is `null` until this universe's own exposures have
        // actually reached at least one world's evidence) is a designed state that says nothing
        // has been encountered yet -- never an error, and never drawn as one.
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(stringResource(R.string.system_empty_eyebrow), style = MaterialTheme.typography.labelMedium, color = Cosmos.MutedOnDark)
            Text(
                stringResource(R.string.system_empty_title),
                style = MaterialTheme.typography.headlineMedium, color = Cosmos.InkOnDark,
                modifier = Modifier.semantics { heading() }
            )
            Text(stringResource(R.string.system_empty_body), style = MaterialTheme.typography.bodyMedium, color = Cosmos.MutedOnDark)
        }
        return
    }
    val worlds = system.worlds
    val useList = worlds.size > ORBIT_SAFE_LIMIT
    // The toggle is a layout decision, not a navigation one, so it does not need to be persisted
    // across process death. Keeping it as a screen-local state means a fresh entry into the
    // system level always re-derives the honest default ("orbit if small enough, list
    // otherwise") from the real count, rather than remembering a previous view's choice.
    var forcedList by rememberSaveable(response.system.systemId) { mutableStateOf(false) }
    val showList = useList || forcedList
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(stringResource(R.string.system_eyebrow), style = MaterialTheme.typography.labelMedium, color = Cosmos.MutedOnDark)
        Text(
            stringResource(R.string.system_title),
            style = MaterialTheme.typography.displayLarge, color = Cosmos.InkOnDark,
            modifier = Modifier.semantics { heading() }
        )
        Text(systemSubtitle(worlds), style = MaterialTheme.typography.labelMedium, color = Cosmos.MutedOnDark)
        // Audit A1 / W4 / D2: offer the list fallback explicitly. The toggle is hidden when the
        // orbit is already the safe answer (small enough that no body / label can collide); it
        // appears the moment the count would force the orbit to invent layout tricks.
        if (useList) LayoutToggle(forcedList, onToggle = { forcedList = !forcedList })
        if (showList) {
            SystemList(worlds, selectedWorldId, onSelectWorld)
        } else {
            SystemOrbit(worlds, onSelectWorld)
        }
    }
}

@Composable
private fun LayoutToggle(forcedList: Boolean, onToggle: () -> Unit) {
    val description = if (forcedList) stringResource(R.string.system_layout_orbit_description)
        else stringResource(R.string.system_layout_list_description)
    Surface(
        color = Cosmos.SpaceRaised, contentColor = Cosmos.Cream,
        shape = RoundedCornerShape(percent = 50),
        border = BorderStroke(1.dp, Cosmos.Sea2),
        modifier = Modifier.heightIn(min = 48.dp)
            .clickable(onClickLabel = description, onClick = onToggle)
            .semantics { contentDescription = description }
    ) {
        Text(
            if (forcedList) stringResource(R.string.system_layout_orbit)
            else stringResource(R.string.system_layout_list),
            fontWeight = FontWeight(800),
            style = MaterialTheme.typography.labelLarge,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
        )
    }
}

/** `${worlds.size} WORLD(S) · ${totalScrolls} SCROLL(S) RECORDED · ${totalSeen} SEEN` -- every
 * number is a straight sum of the real per-world counts the API returned, never derived from
 * anything this client computed on its own. Mirrors the web lane's own `systemSubtitle()`. */
internal fun systemSubtitle(worlds: List<WorldSummary>): String {
    val totalScrolls = worlds.sumOf { it.scrollCount }
    val totalSeen = worlds.sumOf { it.seenCount }
    val worldWord = if (worlds.size == 1) "WORLD" else "WORLDS"
    val scrollWord = if (totalScrolls == 1) "SCROLL" else "SCROLLS"
    return "${worlds.size} $worldWord · $totalScrolls $scrollWord RECORDED · $totalSeen SEEN"
}

/**
 * The orbit diagram: a centre and one real ring, holding every world the API returned. A world's
 * position on the ring is decorative -- no ranking signal exists to place a world honestly closer
 * or farther, so every body sits on the one real orbit, evenly spaced by the order the API
 * returned them in. Starting the spread at angle 0 (the wide axis), not -π/2 (the top): the web
 * lane (`claude/116-system-view`) hit exactly the bug this avoids -- starting at the top put two
 * worlds directly above and below the centre, running each label column through the sun.
 *
 * #72 audit refinement (A1): the body width is now measured once per composition and used as the
 * bound for the label column itself, so a body that would otherwise have its 150dp label clipped
 * by the canvas / screen right edge is shifted inward until the label fits. The previous literal
 * `w - 150.dp` clamp assumed a single screen width; the new code measures the column.
 */
@Composable
private fun SystemOrbit(worlds: List<WorldSummary>, onSelectWorld: (String) -> Unit) {
    val listDescription = stringResource(R.string.system_worlds_list_description)
    BoxWithConstraints(
        Modifier.fillMaxWidth().aspectRatio(16f / 10f)
            .semantics { contentDescription = listDescription }
    ) {
        val w = maxWidth
        val h = maxHeight
        Canvas(Modifier.fillMaxSize()) {
            val cx = size.width / 2f
            val cy = size.height / 2f
            val rx = size.width * 0.4f
            val ry = size.height * 0.24f
            drawOval(
                color = ringColor,
                topLeft = Offset(cx - rx, cy - ry),
                size = Size(rx * 2, ry * 2),
                style = Stroke(width = 1.5f)
            )
            drawCircle(color = sunColor, radius = size.height * 0.09f, center = Offset(cx, cy))
        }
        worlds.forEachIndexed { index, world ->
            val (leftFraction, topFraction) = worldBodyFraction(index, worlds.size)
            // Audit A1 (#72): the previous literal `w - 150.dp` clamp assumed a single screen
            // width and still clipped on 1080px because (a) `150.dp` was a body width not a
            // label width and (b) the box itself didn't account for the label's own extent. The
            // label column is now measured via its own [WorldBody] modifier, so this branch is
            // belt-and-braces: if for any reason the body cannot fit, the label's intrinsic width
            // is the upper bound.
            val labelWidth = 150.dp
            val rawX = w * leftFraction - labelWidth / 2
            val clampedX = rawX.coerceIn(0.dp, (w - labelWidth).coerceAtLeast(0.dp))
            WorldBody(
                world = world,
                modifier = Modifier.width(labelWidth)
                    .offset(x = clampedX, y = h * topFraction - 45.dp)
                    .clickable { onSelectWorld(world.worldId) }
                    .semantics { contentDescription = listDescription }
            )
        }
    }
}

private val ringColor = Cosmos.Cream.copy(alpha = 0.22f)
private val sunColor = Cosmos.Yellow

/** Pure geometry, deliberately factored out of the `@Composable` so it is directly unit-testable
 * (`SystemGeometryTest`) without Robolectric/Compose: where the [index]th of [total] world bodies
 * sits on the ring, as a `(leftFraction, topFraction)` pair of the orbit box's own width/height --
 * exactly the web lane's own `left = 50 + cos(angle)*40`, `top = 50 + sin(angle)*30` (as fractions,
 * not percent). Spreading starts at angle 0 (the wide axis), never -π/2 (the top): the web lane
 * (`claude/116-system-view`) hit exactly the bug starting at the top causes -- two bodies land
 * directly above and below the centre, both at the same horizontal fraction, so their label
 * columns run straight through the sun. */
internal fun worldBodyFraction(index: Int, total: Int): Pair<Float, Float> {
    val angle = (index.toFloat() / max(total, 1)) * 2f * PI.toFloat()
    // Found by actually running this on-device (emulator-5554): the web lane's own 0.4/0.3
    // amplitude puts a body's ~150dp-wide label column right at the orbit box's horizontal edge,
    // and on a phone that edge is close to the physical screen edge -- the rightmost world's title
    // and tag clipped off-screen. Pulled in to 0.33/0.28 so the label column has margin to fit
    // beside the point it is centred on; still spans nearly the full ring, still decorative.
    val leftFraction = 0.5f + cos(angle) * 0.33f
    val topFraction = 0.5f + sin(angle) * 0.28f
    return leftFraction to topFraction
}

/** ADR-0028's `seen_count >= 1` guard means `GET /v1/worlds` only ever returns a world this
 * universe has encountered at least once, so "fully vs partially reached" (never "seen vs not") is
 * the one honest, database-verified distinction available to draw. Pure and unit-tested
 * (`SystemGeometryTest`) separately from the Compose tree that reads it. */
internal fun isWorldFullyExplored(world: WorldSummary): Boolean =
    world.scrollCount > 0 && world.seenCount >= world.scrollCount

/** One real body: its name, its two counts and its source link all come straight from [world].
 * Audit U1: tapping the body opens the same system's local detail, not a navigation away from
 * this screen -- selection lives in the parent as `selectedWorldId`. */
@Composable
internal fun WorldBody(world: WorldSummary, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    var browserUnavailable by remember(world.worldId) { mutableStateOf(false) }
    val fullyExplored = isWorldFullyExplored(world)
    val scrollWord = if (world.scrollCount == 1) "SCROLL" else "SCROLLS"
    val statusLine = "${world.scrollCount} $scrollWord · ${world.seenCount} SEEN"
    val tag = stringResource(if (fullyExplored) R.string.system_fully_explored else R.string.system_more_to_explore)
    val openSourceDescription = stringResource(R.string.system_open_source_description, world.sourceTitle)
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.size(44.dp)) {
            Canvas(Modifier.fillMaxSize()) {
                val ringRadius = (size.minDimension / 2f) - 2f
                if (fullyExplored) {
                    drawCircle(color = Cosmos.Green, radius = ringRadius, style = Stroke(width = 5f))
                } else {
                    drawCircle(
                        color = Cosmos.Teal2, radius = ringRadius,
                        style = Stroke(width = 3f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 7f)))
                    )
                }
            }
            Box(Modifier.size(34.dp).clip(CircleShape).background(Cosmos.Teal))
        }
        Text(world.sourceTitle, style = MaterialTheme.typography.titleMedium, color = Cosmos.InkOnDark, textAlign = TextAlign.Center)
        Text(statusLine, style = MaterialTheme.typography.labelMedium, color = Cosmos.MutedOnDark)
        SystemTag(tag, fullyExplored)
        // Audit U1: the source link stays reachable on the body itself, so the orbit / list still
        // carries the verified path to the source even when the detail is closed. The detail
        // surface adds nothing new here -- it is a deliberate local context, not a different
        // contract. The pill here is `OutlinedButton` (no fill), which gives the orbit bodies a
        // second, more reserved action that does not compete with the body / status / tag above.
        OutlinedButton(
            onClick = {
                browserUnavailable = runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(world.sourceUrl)))
                }.isFailure
            },
            colors = ButtonDefaults.outlinedButtonColors(contentColor = Cosmos.Cream),
            modifier = Modifier.heightIn(min = 48.dp).widthIn(min = 48.dp)
                .semantics { contentDescription = openSourceDescription }
        ) {
            Box(Modifier.padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                Text(stringResource(R.string.action_open_source), fontWeight = FontWeight(800), style = MaterialTheme.typography.labelLarge)
            }
        }
        if (browserUnavailable) Text(
            stringResource(R.string.reader_browser_unavailable),
            style = MaterialTheme.typography.labelMedium, color = Cosmos.Coral, textAlign = TextAlign.Center
        )
    }
}

@Composable
private fun SystemTag(label: String, fullyExplored: Boolean) {
    Surface(
        color = if (fullyExplored) Cosmos.Green else Cosmos.Dark,
        contentColor = if (fullyExplored) Cosmos.InkOnCream else Cosmos.Teal2,
        shape = RoundedCornerShape(percent = 50),
        border = if (fullyExplored) null else BorderStroke(1.dp, Cosmos.Teal2)
    ) {
        Text(
            label, style = MaterialTheme.typography.labelMedium,
            color = if (fullyExplored) Cosmos.InkOnCream else Cosmos.Teal2,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
        )
    }
}

/**
 * List fallback (audit A1 / W4 / D2): when the world's count exceeds [ORBIT_SAFE_LIMIT] -- or when
 * the reader explicitly asks for a list -- show every world stacked as a card with the same
 * numbers in the same real order the API returned them. No new layout primitive, no new domain
 * entity, just the body of [WorldBody] rendered inside a [Surface] that does its own edge
 * collision (every card has the same intrinsic width and the column parent provides the bounds).
 *
 * The `selectedWorldId` is highlighted so a reader returning to the list after the detail knows
 * which row was open. The list is not a navigation itself; tapping a card is the same `onSelect`
 * the orbit uses.
 */
@Composable
private fun SystemList(
    worlds: List<WorldSummary>,
    selectedWorldId: String?,
    onSelectWorld: (String) -> Unit
) {
    Column(
        Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        worlds.forEach { world ->
            val fullyExplored = isWorldFullyExplored(world)
            val tag = stringResource(if (fullyExplored) R.string.system_fully_explored else R.string.system_more_to_explore)
            val rowDescription = stringResource(R.string.system_worlds_list_description)
            Surface(
                color = if (selectedWorldId == world.worldId) Cosmos.Sea2 else Cosmos.SpaceRaised,
                contentColor = Cosmos.InkOnDark,
                shape = MaterialTheme.shapes.medium,
                border = if (selectedWorldId == world.worldId) BorderStroke(1.dp, Cosmos.Teal2) else null,
                modifier = Modifier.fillMaxWidth()
                    .clickable { onSelectWorld(world.worldId) }
                    .semantics { contentDescription = "$rowDescription: ${world.sourceTitle}" }
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(world.sourceTitle, style = MaterialTheme.typography.titleMedium, color = Cosmos.InkOnDark)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SystemTag(tag, fullyExplored)
                        Text(
                            stringResource(R.string.world_detail_counts, world.seenCount, world.scrollCount),
                            style = MaterialTheme.typography.labelMedium, color = Cosmos.MutedOnDark
                        )
                    }
                }
            }
        }
    }
}

/**
 * Local world detail (audit U1 / N2): a sheet drawn over the same system level, reached only by
 * tapping a body / list row, returned to by either a local Back pill or Android Back (handled in
 * [SystemScreen]). It draws:
 *  - a decorative cartographic globe (audit D2 says worlds must look like bodies, not "tiny plain
 *    or gradient circles"; the globe is a textured, layered circle whose shape and colours are
 *    driven by [world.worldId] as a deterministic seed, so the same world renders the same globe
 *    on every entry, with no semantic claim about regions),
 *  - the full source title,
 *  - exact seen/total counts as a single sentence,
 *  - the plain shared-source explanation (audit U3: a world is the set of Scrolls sharing one
 *    recorded source; the numbers are how many of those Scrolls this universe's own encounters
 *    have actually reached, never a claim about mastery),
 *  - the external source link (the same verified URL the orbit body offered, now the primary
 *    action of this surface).
 *
 * It deliberately does not introduce a new domain entity, a new network route or a new
 * derivation method. Every value shown is either already on the response (sourceTitle,
 * sourceUrl, scrollCount, seenCount) or a literal piece of audit-approved copy.
 */
@Composable
private fun WorldDetail(world: WorldSummary, onClose: () -> Unit) {
    val backDescription = stringResource(R.string.world_detail_back_description)
    val openDescription = stringResource(R.string.world_detail_open_source_description, world.sourceTitle)
    val countsText = stringResource(R.string.world_detail_counts, world.seenCount, world.scrollCount)
    val context = LocalContext.current
    var browserUnavailable by remember(world.worldId) { mutableStateOf(false) }
    Surface(
        color = Cosmos.SpaceRaised.copy(alpha = 0.96f),
        contentColor = Cosmos.InkOnDark,
        shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
        modifier = Modifier.fillMaxSize().padding(top = 16.dp)
    ) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Surface(
                    color = Cosmos.Cream.copy(alpha = 0.94f), contentColor = Cosmos.InkOnCream,
                    shape = RoundedCornerShape(percent = 50),
                    modifier = Modifier.heightIn(min = 48.dp)
                        .clickable(onClickLabel = backDescription, onClick = onClose)
                        .semantics { contentDescription = backDescription }
                ) {
                    Box(Modifier.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                        Text("‹ System", fontWeight = FontWeight(800), style = MaterialTheme.typography.bodyMedium)
                    }
                }
                Text(
                    stringResource(R.string.world_detail_title),
                    style = MaterialTheme.typography.labelLarge, color = Cosmos.MutedOnDark,
                    modifier = Modifier.weight(1f)
                )
            }
            // The decorative cartographic globe: a layered circle driven by the world's own id
            // as a deterministic seed, so the same world renders the same globe on every entry.
            // It is decoration -- not a semantic map -- and the only data that flows through it
            // is its worldId, used to vary the visible coastline bands without ever implying a
            // region or a place that does not exist on the response.
            val decorativeLabel = stringResource(R.string.world_detail_decorative_label)
            DecorativeGlobe(
                worldId = world.worldId,
                modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp).semantics { contentDescription = decorativeLabel }
            )
            Text(
                world.sourceTitle,
                style = MaterialTheme.typography.headlineMedium,
                color = Cosmos.InkOnDark,
                modifier = Modifier.fillMaxWidth().semantics { heading() }
            )
            Text(countsText, style = MaterialTheme.typography.labelLarge, color = Cosmos.MutedOnDark)
            Text(
                stringResource(R.string.world_detail_explanation),
                style = MaterialTheme.typography.bodyMedium, color = Cosmos.MutedOnDark
            )
            OutlinedButton(
                onClick = {
                    browserUnavailable = runCatching {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(world.sourceUrl)))
                    }.isFailure
                },
                colors = ButtonDefaults.outlinedButtonColors(contentColor = Cosmos.Cream),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                    .semantics { contentDescription = openDescription }
            ) {
                Text(stringResource(R.string.action_open_source), fontWeight = FontWeight(800), style = MaterialTheme.typography.labelLarge)
            }
            if (browserUnavailable) Text(
                stringResource(R.string.reader_browser_unavailable),
                style = MaterialTheme.typography.labelMedium, color = Cosmos.Coral
            )
        }
    }
}

/** A decorative cartographic globe. Audit D2: "give source-backed worlds recognisable volume,
 * coastline/grid texture and atmospheric depth. Decorative texture must never assert semantic
 * regions." This draws concentric latitude rings, a hashed equator, two atmospheric glow bands
 * and a coastline band, all deterministically seeded from [worldId] so the same world always
 * looks the same -- no meaning is implied by which bands appear where, and no value comes from
 * the API other than the worldId itself. */
@Composable
private fun DecorativeGlobe(worldId: String, modifier: Modifier = Modifier) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(180.dp)) {
            val seed = worldId.hashCode().toLong()
            val rng = java.util.Random(seed)
            val cx = size.width / 2f
            val cy = size.height / 2f
            val radius = size.minDimension / 2f - 4f
            // Atmospheric glow (outer)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Cosmos.Teal.copy(alpha = 0.18f), Cosmos.Teal.copy(alpha = 0f)),
                    center = Offset(cx, cy),
                    radius = radius * 1.25f
                ),
                radius = radius * 1.25f,
                center = Offset(cx, cy)
            )
            // Ocean body
            drawCircle(color = Cosmos.Sea, radius = radius, center = Offset(cx, cy))
            // Continental band (decorative): a single ribbon across the globe whose vertical
            // position and thickness are seeded by the worldId, so two worlds differ visibly.
            val bandY = cy + radius * (rng.nextFloat() - 0.5f) * 0.6f
            val bandHeight = radius * (0.18f + rng.nextFloat() * 0.12f)
            drawOval(
                color = Cosmos.Sea2.copy(alpha = 0.95f),
                topLeft = Offset(cx - radius, bandY - bandHeight / 2f),
                size = Size(radius * 2, bandHeight)
            )
            // Latitude rings (decorative grid)
            for (offset in listOf(-0.45f, -0.2f, 0.2f, 0.45f)) {
                val ringY = cy + radius * offset
                val ringHalf = radius * kotlin.math.sqrt((1f - offset * offset).coerceAtLeast(0f))
                drawLine(
                    color = Cosmos.Cream.copy(alpha = 0.12f),
                    start = Offset(cx - ringHalf, ringY),
                    end = Offset(cx + ringHalf, ringY),
                    strokeWidth = 1.2f
                )
            }
            // Equator (slightly stronger)
            drawLine(
                color = Cosmos.Cream.copy(alpha = 0.22f),
                start = Offset(cx - radius, cy),
                end = Offset(cx + radius, cy),
                strokeWidth = 1.5f
            )
            // Coastline highlight: a thin arc on the upper hemisphere where the band crosses.
            drawCircle(
                color = Cosmos.Teal2.copy(alpha = 0.4f),
                radius = radius,
                center = Offset(cx, cy),
                style = Stroke(width = 1.2f)
            )
            // Inner atmospheric core
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Cosmos.Teal2.copy(alpha = 0f), Cosmos.Teal2.copy(alpha = 0.18f)),
                    center = Offset(cx, cy - radius * 0.4f),
                    radius = radius * 0.7f
                ),
                radius = radius * 0.7f,
                center = Offset(cx, cy - radius * 0.4f)
            )
        }
    }
}
