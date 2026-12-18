package fr.sgab31.intono.domain.model

data class PitchResult(
    val timestampMillis: Long,
    val frequencyHz: Double,
    val midiNote: Double,
    val nearestMidiNote: Int,
    val centsDeviation: Double,
    val confidence: Float,
    val stable: Boolean,
    val rms: Double,
)

data class PitchSample(
    val timestampMillis: Long,
    val frequencyHz: Double?,
    val confidence: Float,
    val rms: Double,
    val stable: Boolean,
)

enum class ConfidenceLabel { LOW, MEDIUM, HIGH }
