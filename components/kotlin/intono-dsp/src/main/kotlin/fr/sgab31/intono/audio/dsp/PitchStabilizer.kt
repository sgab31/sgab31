package fr.sgab31.intono.audio.dsp

import fr.sgab31.intono.domain.model.PitchResult
import fr.sgab31.intono.domain.music.MusicMath
import kotlin.math.abs
import kotlin.math.roundToInt

class PitchStabilizer(
    private val windowMillis: Long = 250,
    private val minimumConfidence: Float = 0.70f,
    private val maximumSpreadCents: Double = 40.0,
) {
    private data class Candidate(val timestampMillis: Long, val frequencyHz: Double, val confidence: Float, val rms: Double)
    private val history = ArrayDeque<Candidate>()
    private var lastAcceptedMidi: Double? = null
    private var pendingOctaveMidi: Double? = null
    private var pendingOctaveFrames = 0

    fun accept(timestampMillis: Long, frequencyHz: Double, confidence: Float, rms: Double): PitchResult? {
        if (confidence < minimumConfidence || frequencyHz !in 45.0..2000.0) return null
        val rawMidi = MusicMath.frequencyToMidi(frequencyHz)
        val previous = lastAcceptedMidi
        if (previous != null && abs(rawMidi - previous) in 11.3..12.7) {
            if (pendingOctaveMidi?.let { abs(it - rawMidi) < 0.4 } == true) pendingOctaveFrames++ else {
                pendingOctaveMidi = rawMidi
                pendingOctaveFrames = 1
            }
            if (pendingOctaveFrames < 3) return null
        } else {
            pendingOctaveMidi = null
            pendingOctaveFrames = 0
        }

        history.addLast(Candidate(timestampMillis, frequencyHz, confidence, rms))
        while (history.isNotEmpty() && history.first().timestampMillis < timestampMillis - windowMillis) history.removeFirst()
        val medianFrequency = history.map { it.frequencyHz }.sorted().let { it[it.size / 2] }
        val midiValues = history.map { MusicMath.frequencyToMidi(it.frequencyHz) }
        val spreadCents = (midiValues.maxOrNull()!! - midiValues.minOrNull()!!) * 100.0
        val medianMidi = MusicMath.frequencyToMidi(medianFrequency)
        val stable = history.size >= 3 && spreadCents <= maximumSpreadCents
        lastAcceptedMidi = medianMidi
        return PitchResult(
            timestampMillis = timestampMillis,
            frequencyHz = medianFrequency,
            midiNote = medianMidi,
            nearestMidiNote = medianMidi.roundToInt(),
            centsDeviation = MusicMath.centsFromNearestNote(medianMidi),
            confidence = history.map { it.confidence }.average().toFloat(),
            stable = stable,
            rms = history.map { it.rms }.average(),
        )
    }

    fun reset() {
        history.clear()
        lastAcceptedMidi = null
        pendingOctaveMidi = null
        pendingOctaveFrames = 0
    }
}
