package com.sgab.synflow.keyboard

import com.sgab.synflow.input.PointerSample
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot

object SwipeDirectionChangeDetector {
    fun find(
        samples: List<PointerSample>,
        minimumLegDistance: Float,
        minimumTurnDegrees: Float = 50f,
    ): List<Int> {
        if (samples.size < 3 || minimumLegDistance <= 0f) return emptyList()

        val anchors = ArrayList<Int>()
        anchors.add(0)
        var lastAnchor = 0
        for (index in 1 until samples.lastIndex) {
            val previous = samples[lastAnchor]
            val current = samples[index]
            if (hypot(current.x - previous.x, current.y - previous.y) >= minimumLegDistance) {
                anchors.add(index)
                lastAnchor = index
            }
        }
        val last = samples.lastIndex
        if (lastAnchor != last) {
            val previous = samples[lastAnchor]
            val current = samples[last]
            if (hypot(current.x - previous.x, current.y - previous.y) > 0f) anchors.add(last)
        }
        if (anchors.size < 3) return emptyList()

        val maximumCosine = cos(minimumTurnDegrees * PI / 180.0).toFloat()
        val changes = ArrayList<Int>()
        for (anchorIndex in 1 until anchors.lastIndex) {
            val previous = samples[anchors[anchorIndex - 1]]
            val pivot = samples[anchors[anchorIndex]]
            val next = samples[anchors[anchorIndex + 1]]
            val firstX = pivot.x - previous.x
            val firstY = pivot.y - previous.y
            val secondX = next.x - pivot.x
            val secondY = next.y - pivot.y
            val magnitude = hypot(firstX, firstY) * hypot(secondX, secondY)
            if (magnitude > 0f && (firstX * secondX + firstY * secondY) / magnitude <= maximumCosine) {
                changes.add(anchors[anchorIndex])
            }
        }
        return changes
    }
}
