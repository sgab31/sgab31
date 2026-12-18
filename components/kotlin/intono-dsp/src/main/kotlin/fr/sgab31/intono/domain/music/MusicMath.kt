package fr.sgab31.intono.domain.music

import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt

object MusicMath {
    private val noteNames = arrayOf("C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B")
    private val frenchNoteNames = arrayOf("Do", "Do♯", "Ré", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "La♭", "La", "Si♭", "Si")

    fun frequencyToMidi(frequencyHz: Double): Double {
        require(frequencyHz > 0.0) { "Frequency must be positive" }
        return 69.0 + 12.0 * (ln(frequencyHz / 440.0) / ln(2.0))
    }

    fun midiToFrequency(midiNote: Double): Double = 440.0 * 2.0.pow((midiNote - 69.0) / 12.0)

    fun centsFromNearestNote(midiNote: Double): Double = (midiNote - midiNote.roundToInt()) * 100.0

    fun noteName(nearestMidiNote: Int): String {
        val pitchClass = Math.floorMod(nearestMidiNote, 12)
        val octave = Math.floorDiv(nearestMidiNote, 12) - 1
        return "${noteNames[pitchClass]}$octave"
    }

    fun frenchNoteName(nearestMidiNote: Int): String {
        val pitchClass = Math.floorMod(nearestMidiNote, 12)
        val octave = Math.floorDiv(nearestMidiNote, 12) - 1
        return "${frenchNoteNames[pitchClass]}$octave"
    }
}
