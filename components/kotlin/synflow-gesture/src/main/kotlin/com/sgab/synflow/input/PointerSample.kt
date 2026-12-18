package com.sgab.synflow.input

enum class PointerPhase {
    DOWN,
    MOVE,
    UP,
    CANCEL,
}

data class PointerSample(
    val pointerId: Int,
    val phase: PointerPhase,
    val x: Float,
    val y: Float,
    val timestampNanos: Long,
    val segmentId: Int,
)
