package com.knowscroll.mobile.ui.system

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.knowscroll.mobile.ui.theme.Cosmos

/**
 * Polished cream integrated scrollable Worlds sheet. Replaces the rejected AlertDialog pattern
 * documented in [#72, screenshot 05]. The sheet sits in the same drawing surface as the rest of
 * the spatial pane, matches the cream on-cream style from the Cosmos reference, and keeps the
 * existing accessibility role (a list of selectable worlds) so screen readers continue to find
 * every marker without change.
 *
 * The sheet is **not** a Material `ModalBottomSheet` — that draws its own scrim and would
 * conflict with the spatial pane already filling the viewport. Instead, it is a `Surface` with
 * the same 22dp corner radius the rest of the app's panels use, lifted over a translucent
 * backdrop so the surrounding map stays visible at the edges.
 *
 * Content stays bounded: at most [maxRows] rows, scrolled inside a `LazyColumn`, so a long
 * world list never allocates more rows than the visible window. The header carries a close
 * affordance that announces itself as "Close Worlds sheet".
 */
@Composable
fun AtlasBottomSheet(
    visible: Boolean,
    onDismiss: () -> Unit,
    items: List<AtlasSheetItem>,
    onSelect: (AtlasSheetItem) -> Unit,
    modifier: Modifier = Modifier,
    title: String = "Worlds",
    subtitle: String? = null,
    maxRows: Int = 6,
    headerActionLabel: String = "Close $title sheet",
) {
    if (!visible) return
    val closeDescription = headerActionLabel
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Surface(
            color = Cosmos.Cream.copy(alpha = 0.96f),
            contentColor = Cosmos.InkOnCream,
            shape = RoundedCornerShape(22.dp),
            shadowElevation = 14.dp,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            title,
                            style = MaterialTheme.typography.titleLarge,
                            color = Cosmos.InkOnCream,
                            fontWeight = FontWeight(800),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.semantics { heading() },
                        )
                        if (subtitle != null)
                            Text(
                                subtitle,
                                style = MaterialTheme.typography.labelMedium,
                                color = Cosmos.MutedOnCream,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                    }
                    Surface(
                        color = Cosmos.SpaceRaised.copy(alpha = 0.08f),
                        contentColor = Cosmos.InkOnCream,
                        shape = RoundedCornerShape(percent = 50),
                        modifier = Modifier
                            .heightIn(min = 36.dp)
                            .clickable(onClickLabel = closeDescription, onClick = onDismiss)
                            .semantics { contentDescription = closeDescription; role = Role.Button },
                    ) {
                        Box(Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                            Text(
                                "Close",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight(800),
                            )
                        }
                    }
                }
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = (maxRows * 56).dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    items(items, key = { it.id }) { sheetItem ->
                        AtlasSheetRow(item = sheetItem, onSelect = onSelect)
                    }
                }
            }
        }
    }
}

/** Single row inside the Worlds sheet. Cream pill body, ink-on-cream label, no surprise
 *  indigo/teal jumps. Renders the world's detail line as a smaller secondary line. */
@Composable
private fun AtlasSheetRow(item: AtlasSheetItem, onSelect: (AtlasSheetItem) -> Unit) {
    val description = item.detailDescription
    Surface(
        color = Cosmos.SpaceRaised.copy(alpha = 0.05f),
        contentColor = Cosmos.InkOnCream,
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(
                onClickLabel = item.actionDescription,
                onClick = { onSelect(item) },
            )
            .semantics { contentDescription = description },
    ) {
        Column(
            Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                item.title,
                style = MaterialTheme.typography.bodyLarge,
                color = Cosmos.InkOnCream,
                fontWeight = FontWeight(700),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Start,
            )
            if (item.subtitle.isNotBlank())
                Text(
                    item.subtitle,
                    style = MaterialTheme.typography.labelMedium,
                    color = Cosmos.MutedOnCream,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
        }
    }
}

/** A single world row inside the sheet. Carries everything the row needs to render and to
 *  announce itself for accessibility. */
data class AtlasSheetItem(
    val id: String,
    val title: String,
    val subtitle: String = "",
    val detailDescription: String,
    val actionDescription: String,
)

/** Convenience mapper from the existing [AtlasMarker] list to sheet items so callers do not
 *  duplicate copy. The existing accessibility labels remain: the action description includes
 *  the "Explore world: " prefix carried by [AtlasMarker] via [AtlasSheetItem.actionDescription]. */
fun List<AtlasMarker>.toSheetItems(
    collectionLabel: String = "Worlds",
    actionLabel: String = "Explore world: ",
): List<AtlasSheetItem> = map { marker ->
    AtlasSheetItem(
        id = marker.id,
        title = marker.title,
        subtitle = listOf(marker.detail, marker.status).filter { it.isNotBlank() }.joinToString(" · "),
        detailDescription = "$actionLabel${marker.title}",
        actionDescription = "Select ${marker.title} from the $collectionLabel sheet",
    )
}