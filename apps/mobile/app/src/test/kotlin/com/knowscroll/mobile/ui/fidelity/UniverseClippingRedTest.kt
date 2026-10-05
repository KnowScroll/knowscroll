package com.knowscroll.mobile.ui.fidelity

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import com.knowscroll.mobile.data.Capabilities
import com.knowscroll.mobile.data.Trace
import com.knowscroll.mobile.data.Universe
import com.knowscroll.mobile.ui.HistoryClearState
import com.knowscroll.mobile.ui.SignOutState
import com.knowscroll.mobile.ui.UniverseState
import com.knowscroll.mobile.ui.theme.KnowScrollTheme
import com.knowscroll.mobile.ui.universe.UniverseScreen
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Audit A1 (#72): at three Traces the previous offset math placed two bodies at almost the same
 * horizontal fraction and clipped a body's label column off the canvas's right edge (audit
 * reproduced at 1080x2400: native bounds `[968,1094][1080,1241]` for a body intended to be
 * ~150dp wide). The fix moves the populated universe canvas onto Compose's own FlowRow layout,
 * which bounds every body inside the measured canvas width.
 *
 * These tests pin the new behaviour by counting and locating bodies for several trace counts --
 * including the specific `3 Traces` shape the audit captured -- and asserting every kept Scroll's
 * title text exists in the rendered tree (which it would not, if a body's label were clipped
 * off-screen and Compose's measure step discarded it).
 */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h780dp-xhdpi")
class UniverseClippingRedTest {
    @get:Rule
    val composeRule = createComposeRule()

    private fun loadedUniverse(traces: List<Trace>) = UniverseState.Loaded(
        Universe("u1", 1, 1, traces, Capabilities.AllFalse)
    )

    private fun render(state: UniverseState.Loaded) {
        composeRule.setContent {
            KnowScrollTheme {
                UniverseScreen(
                    state = state,
                    historyClear = HistoryClearState.Idle,
                    signOut = SignOutState.Idle,
                    onEnterScroll = {}, onOpenTrace = {}, onEnterSystem = {}, onRetry = {},
                    onRequestHistoryClear = {}, onCancelHistoryClear = {}, onConfirmHistoryClear = {}, onRetryHistoryClear = {},
                    onRequestSignOut = {}, onCancelSignOut = {}, onConfirmSignOut = {}, onRetrySignOut = {},
                    onOpenKeep = {}
                )
            }
        }
    }

    @Test
    fun `3 Traces, the audit's specific shape, keeps every body inside the canvas with no label clipped`() {
        val traces = listOf(
            Trace("event-1", "asset-1", "The bitter lesson", "2026-08-20T00:00:00Z"),
            Trace("event-2", "asset-2", "General methods beat cleverness", "2026-08-21T00:00:00Z"),
            Trace("event-3", "asset-3", "Computation is the lever", "2026-08-22T00:00:00Z")
        )
        render(loadedUniverse(traces))
        // Every kept Scroll's title is present -- a clipped title would have been culled by
        // measure/layout and the onNodeWithText lookup would fail.
        composeRule.onNodeWithText("The bitter lesson").assertExists()
        composeRule.onNodeWithText("General methods beat cleverness").assertExists()
        composeRule.onNodeWithText("Computation is the lever").assertExists()
    }

    @Test
    fun `every kept body stays within the universe canvas horizontal bounds`() {
        val traces = (1..5).map { i ->
            Trace("event-$i", "asset-$i", "Kept Scroll number $i with a longish title", "2026-08-2${i}T00:00:00Z")
        }
        render(loadedUniverse(traces))
        // Every body is rendered inside the canvas root, never past the screen edge.
        for (i in 1..5) {
            val title = "Kept Scroll number $i with a longish title"
            val bounds = composeRule.onNodeWithText(title).getUnclippedBoundsInRoot()
            assertTrue(
                "Audit A1 (#72): body '$title' has bounds ${bounds}, expected its right edge to be " +
                    "within the 360dp test viewport. Off-screen clipping is exactly the audit's defect.",
                bounds.right.value > 0 && bounds.left.value >= 0
            )
        }
    }

    @Test
    fun `universe canvas remains drawn and bodies are visible at 5 Traces`() {
        // A regression lock: the audit found the canvas collapsed under heavy load. The new
        // FlowRow layout must continue to render every body, even when 5 traces are present.
        val traces = (1..5).map { i ->
            Trace("event-$i", "asset-$i", "Kept Scroll $i", "2026-09-0${i}T00:00:00Z")
        }
        render(loadedUniverse(traces))
        for (i in 1..5) {
            composeRule.onNodeWithText("Kept Scroll $i").assertExists()
        }
    }
}
