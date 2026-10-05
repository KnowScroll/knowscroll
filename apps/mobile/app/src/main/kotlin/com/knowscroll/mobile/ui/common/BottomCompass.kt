package com.knowscroll.mobile.ui.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.knowscroll.mobile.R
import com.knowscroll.mobile.ui.theme.Cosmos

/** Which section the bottom compass currently marks as active. */
enum class CompassTab { Atlas, Cable, Keep }

/**
 * docs/product/ui-system.md section 4b: "Bottom compass, taken from Living Observatory's own
 * `.dock`: floating rather than docked to the edge, centred, 25px from the bottom, 18px radius,
 * 6px padding, 5px between entries, each entry 13px/18px padding at 12px type, with the current
 * entry marked". Section 5b names the destinations that actually exist once a contract backs
 * them: "**Cable** (read), **Atlas** (universe), **Keep** (Traces) are real" -- the same three
 * the web build (#110) shipped. Android's own §4b draft shipped before the Keep contract
 * (`GET /v1/universe`'s `traces`, `GET /v1/traces/:eventId`) was wired up on this client, and
 * named its two placeholders "Home"/"Scroll"; now that Keep has real data this compass grows the
 * third entry exactly as that section said it would, and takes the same three names web did so
 * the two surfaces read as the same product rather than diverging on new labels of their own.
 *
 * #72 audit refinement (D3): the entries are now drawn in the order **Cable / Atlas / Keep**,
 * matching the brief's exact wording and the audit's own reading. The previous order
 * (Atlas / Cable / Keep) was the original Android draft's accident and the audit's specific
 * finding; the two surfaces now agree.
 *
 * "Floating" here means visually floating (rounded, shadowed, inset from the edge) rather than an
 * edge-to-edge bar — not that it is drawn as an absolutely-positioned overlay on top of screen
 * content. It is laid out as the last row of the screen's own column instead, so it can never cover
 * an interactive control underneath it — the exact failure mode #110's evidence README recorded
 * three times on the desktop surface (rails and sheets clipping or hiding reachable controls).
 * Recorded as a deviation from the literal word "floating", not from its intent.
 *
 * `selected` is non-null on every level now. The system level (#116) is reached from Atlas and
 * returns to it, and the audit (D3 / N2, #72) reads Atlas as the natural parent for the system
 * level -- marking Atlas current tells both sighted readers and assistive tech where they are
 * nested, rather than the previous "no tab current" reading that read as "you are nowhere".
 */
@Composable
fun BottomCompass(
    selected: CompassTab?,
    onSelectAtlas: () -> Unit,
    onSelectCable: () -> Unit,
    onSelectKeep: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(modifier.fillMaxWidth().padding(bottom = 25.dp), contentAlignment = Alignment.Center) {
        // docs/product/ui-system.md section 5b's dock recipe: `rgba(6,26,39,.78)` translucent fill,
        // a hairline `rgba(255,255,255,.12)` border. Deviation: the reference's own
        // `backdrop-filter: blur(12px)` (blurring whatever sits behind the dock) is not
        // implemented -- that needs API 31+ RenderEffect plumbing this app does not have -- so
        // only the translucency, border and shadow are real; nothing here fakes the blur.
        Surface(
            color = Cosmos.SpaceRaised.copy(alpha = 0.78f),
            contentColor = Cosmos.InkOnDark,
            shape = RoundedCornerShape(22.dp),
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.12f)),
            shadowElevation = 10.dp
        ) {
            Row(Modifier.padding(6.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                // Audit D3 (#72): shared dock order is Cable / Atlas / Keep on every level --
                // Cable (read) first, Atlas (universe) middle, Keep (Traces) last -- matching
                // the brief's wording and the audit's reading.
                CompassEntry(
                    glyph = "≡",
                    label = stringResource(R.string.compass_cable),
                    selected = selected == CompassTab.Cable,
                    onClick = onSelectCable
                )
                CompassEntry(
                    glyph = "◐",
                    label = stringResource(R.string.compass_atlas),
                    selected = selected == CompassTab.Atlas,
                    onClick = onSelectAtlas
                )
                CompassEntry(
                    glyph = "✦",
                    label = stringResource(R.string.compass_keep),
                    selected = selected == CompassTab.Keep,
                    onClick = onSelectKeep
                )
            }
        }
    }
}

@Composable
private fun CompassEntry(glyph: String, label: String, selected: Boolean, onClick: () -> Unit) {
    Surface(
        color = if (selected) Color.White.copy(alpha = 0.14f) else Color.Transparent,
        contentColor = if (selected) Cosmos.InkOnDark else Cosmos.InkOnDark.copy(alpha = 0.7f),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier
            .heightIn(min = 48.dp)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
    ) {
        Column(
            modifier = Modifier.padding(PaddingValues(horizontal = 18.dp, vertical = 8.dp)),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(glyph, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            Text(label, fontSize = 10.5.sp, fontWeight = FontWeight(700))
        }
    }
}
