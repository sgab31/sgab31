package com.sgab.synflow.keyboard

import com.sgab.synflow.input.PointerPhase
import com.sgab.synflow.input.PointerSample
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SwipeDirectionChangeDetectorTest {
    @Test
    fun `straight gesture has no main direction change`() {
        val changes = SwipeDirectionChangeDetector.find(
            samples = samples(0f to 0f, 20f to 1f, 40f to -1f, 60f to 0f),
            minimumLegDistance = 10f,
        )

        assertTrue(changes.isEmpty())
    }

    @Test
    fun `right angle marks the shared sampled pivot`() {
        val path = samples(0f to 0f, 30f to 0f, 60f to 0f, 60f to 30f, 60f to 60f)
        val changes = SwipeDirectionChangeDetector.find(path, minimumLegDistance = 20f)

        assertEquals(listOf(2), changes)
        assertEquals(60f, path[changes.single()].x)
        assertEquals(0f, path[changes.single()].y)
    }

    @Test
    fun `sub threshold jitter is ignored`() {
        val changes = SwipeDirectionChangeDetector.find(
            samples = samples(0f to 0f, 2f to 4f, 5f to -3f, 8f to 2f, 40f to 0f),
            minimumLegDistance = 12f,
        )

        assertTrue(changes.isEmpty())
    }

    private fun samples(vararg points: Pair<Float, Float>): List<PointerSample> =
        points.mapIndexed { index, point ->
            PointerSample(
                pointerId = 0,
                phase = when (index) {
                    0 -> PointerPhase.DOWN
                    points.lastIndex -> PointerPhase.UP
                    else -> PointerPhase.MOVE
                },
                x = point.first,
                y = point.second,
                timestampNanos = index * 1_000_000L,
                segmentId = 4,
            )
        }
}
