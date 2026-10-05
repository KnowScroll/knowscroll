package com.knowscroll.mobile.ui.system

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Worlds sheet replaces the rejected AlertDialog. These tests assert the mapping from the
 *  existing AtlasMarker (the spatial pane's current data shape) to the sheet rows keeps the
 *  same accessibility copy the rest of the app already announces. */
class AtlasBottomSheetTest {

    private val markers = listOf(
        AtlasMarker("nasa", "NASA · Orbits and Kepler's Laws", "3 scrolls · 2 seen", "MORE TO EXPLORE"),
        AtlasMarker("nasa-stars", "NASA · Stars", "1 scroll · 1 seen", "ALL SCROLLS ENCOUNTERED"),
        AtlasMarker("deepmind", "DeepMind · Reward Models", "5 scrolls · 0 seen", "MORE TO EXPLORE"),
    )

    @Test
    fun sheetItemsCoverEveryMarker() {
        val items = markers.toSheetItems()
        assertEquals(markers.size, items.size)
        assertEquals(markers.map { it.id }.toSet(), items.map { it.id }.toSet())
    }

    @Test
    fun sheetItemsCarryExistingActionLabel() {
        val items = markers.toSheetItems(collectionLabel = "Worlds", actionLabel = "Explore world: ")
        items.forEach { item ->
            assertTrue(
                "description should carry the actionLabel prefix the rest of the app uses",
                item.detailDescription.startsWith("Explore world: "),
            )
        }
    }

    @Test
    fun sheetItemsExposeSelectableCopy() {
        val items = markers.toSheetItems(collectionLabel = "Worlds", actionLabel = "Explore world: ")
        items.forEach { item ->
            assertTrue(item.title.isNotBlank())
            assertTrue(item.actionDescription.contains(item.title))
        }
    }

    @Test
    fun sheetItemsCombineDetailAndStatusIntoOneLine() {
        val items = markers.toSheetItems()
        val nasa = items.first { it.id == "nasa" }
        // The detail line in the sheet is a single-line summary of the marker's detail + status.
        assertEquals("3 scrolls · 2 seen · MORE TO EXPLORE", nasa.subtitle)
    }

    @Test
    fun sheetItemsHandleBlankDetailAndStatus() {
        val items = listOf(
            AtlasMarker("solo", "Lonely world"),
        ).toSheetItems()
        assertEquals(1, items.size)
        assertEquals("Lonely world", items[0].title)
        // No detail or status -> empty subtitle, not a stray separator.
        assertEquals("", items[0].subtitle)
    }
}