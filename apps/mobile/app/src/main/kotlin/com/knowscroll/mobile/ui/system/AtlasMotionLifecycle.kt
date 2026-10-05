package com.knowscroll.mobile.ui.system

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.knowscroll.mobile.ui.common.rememberReducedMotion
import kotlin.math.max
import kotlin.math.min

/**
 * Compose-side, draw-phase motion lifecycle.
 *
 * The Cosmos reference animates orbits, moon position, star pulse and star drift with a
 * `requestAnimationFrame` loop tied to `document.timeline`. The native port maps that to
 * `withFrameNanos` driven from a single composable owner per scene, never per marker, so the
 * scene-level [Canvas] redraws without recomposing the whole tree. The animation:
 *
 *   - pauses when the host [Lifecycle] drops below [Lifecycle.State.STARTED] (backgrounded,
 *     configuration change with no resumed state, or pulled off the back stack);
 *   - pauses or zeroes out when the platform's reduced-motion setting (`ANIMATOR_DURATION_SCALE
 *     == 0f`) is on, exactly as the Cosmos reference's `@media (prefers-reduced-motion:
 *     reduce)` block does — bodies still draw, just without drift;
 *   - caps per-frame `dt` so a long pause plus resume cannot fast-forward orbits past the user's
 *     inspection; the elapsed time stops accumulating when paused.
 *
 * The motion clock is exposed as a [State] holding elapsed milliseconds. Composables that draw
 * motion read it inside `Canvas` and let Compose recompose only the canvas block, not their
 * callers. Two helpers are provided:
 *
 *   - [AtlasMotionFrame] — a single draw-phase [Canvas] that paints motion only when the host
 *     observer is resumed;
 *   - [rememberAtlasMotion] — pure state holder, used by SolarSystemScene / ContinentPreview
 *     to read the elapsed clock without claiming the slot.
 *
 * No entry point triggers recomposition of the entire scene: callers compose their tree once,
 * and the per-frame motion work is only inside [Canvas] draw blocks.
 */
val LocalAtlasMotion = compositionLocalOf<State<Long>> { error("AtlasMotion not provided") }

@Composable
fun AtlasMotionProvider(
    reducedMotion: Boolean = rememberReducedMotion(),
    content: @Composable () -> Unit,
) {
    val lifecycleOwner = LocalLifecycleOwner.current
    val resumed = remember { mutableStateOf(lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
    val elapsedState = remember { mutableLongStateOf(0L) }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            resumed.value =
                when (event) {
                    Lifecycle.Event.ON_RESUME -> true
                    Lifecycle.Event.ON_PAUSE -> false
                    else -> resumed.value
                }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    androidx.compose.runtime.CompositionLocalProvider(
        LocalAtlasMotion provides elapsedState,
    ) {
        if (reducedMotion) {
            // Reduced motion: still surface a 0L clock so callers don't branch on null. Bodies
            // still draw; the orbit/spin expressions all degrade to the initial frame.
            content()
        } else {
            androidx.compose.runtime.LaunchedEffect(resumed.value) {
                if (!resumed.value) return@LaunchedEffect
                var last = 0L
                var pausedAt: Long? = null
                while (true) {
                    androidx.compose.runtime.withFrameNanos { now ->
                        if (pausedAt == null) {
                            // Cap delta at 32ms (about two frames at 60Hz) so a long pause plus
                            // resume never fast-forwards the orbits past their inspection pose.
                            val dt = if (last == 0L) 0L else min((now - last) / 1_000_000L, 32L)
                            last = now
                            elapsedState.longValue = elapsedState.longValue + dt
                        } else {
                            // We were paused; shift the previous frame so the next delta is small.
                            last = now
                            pausedAt = null
                        }
                    }
                }
            }
            content()
        }
    }
}

/** Convenience wrapper for a single draw-phase canvas that wants the motion clock. */
@Composable
fun AtlasMotionFrame(
    modifier: Modifier = Modifier,
    reducedMotion: Boolean = rememberReducedMotion(),
    onFrame: (elapsedMs: Long, isReducedMotion: Boolean) -> Unit,
) {
    val motion = LocalAtlasMotion.current
    Canvas(modifier) {
        onFrame(motion.value, reducedMotion)
    }
}

/** Pure-clock accessor for callers that already have their own Canvas. */
@Composable
fun rememberAtlasMotion(): Pair<State<Long>, Boolean> {
    val motion = LocalAtlasMotion.current
    val reduced = rememberReducedMotion()
    return motion to reduced
}

/**
 * Time helpers used by every draw-phase expression in this package so reduced-motion and
 * capped-delta share one source of truth.
 */
internal object AtlasMotionMath {
    /** Advance [base] by [deltaMs] unless [reducedMotion] is on, in which case freeze it. */
    fun tick(base: Float, deltaMs: Float, reducedMotion: Boolean): Float =
        if (reducedMotion) base else base + deltaMs

    /** Cap [dt] to a single frame's worth at 60Hz so a long pause cannot fast-forward. */
    fun safeDelta(rawDeltaMs: Float): Float = max(0f, min(rawDeltaMs, 32f))
}

/** Mutable version of the lifecycle-resumed flag, exposed for tests. */
internal fun resumedState(initial: Boolean = true): MutableState<Boolean> = mutableStateOf(initial)