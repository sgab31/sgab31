package fr.sgab31.intono.domain.music

import org.junit.Assert.assertEquals
import org.junit.Test

class MusicMathTest {
    @Test fun `440 Hz is A4 and MIDI 69`() {
        val midi = MusicMath.frequencyToMidi(440.0)
        assertEquals(69.0, midi, 1e-9)
        assertEquals("A4", MusicMath.noteName(midi.toInt()))
        assertEquals(0.0, MusicMath.centsFromNearestNote(midi), 1e-9)
    }

    @Test fun `middle C conversion round trips`() {
        val frequency = 261.625565
        val midi = MusicMath.frequencyToMidi(frequency)
        assertEquals(60.0, midi, 1e-6)
        assertEquals(frequency, MusicMath.midiToFrequency(midi), 1e-6)
        assertEquals("C4", MusicMath.noteName(60))
    }

    @Test(expected = IllegalArgumentException::class)
    fun `non positive frequency is rejected`() { MusicMath.frequencyToMidi(0.0) }

    @Test fun `MIDI 60 naming convention is explicit`() {
        assertEquals(261.625565, MusicMath.midiToFrequency(60.0), 1e-6)
        assertEquals("C4", MusicMath.noteName(60))
        assertEquals("Do4", MusicMath.frenchNoteName(60))
    }

    @Test fun `names cover multiple octaves and preferred enharmonics`() {
        assertEquals("C♯3", MusicMath.noteName(49))
        assertEquals("E♭3", MusicMath.noteName(51))
        assertEquals("A4", MusicMath.noteName(69))
        assertEquals("Do♯3", MusicMath.frenchNoteName(49))
        assertEquals("Mi♭3", MusicMath.frenchNoteName(51))
    }
}
