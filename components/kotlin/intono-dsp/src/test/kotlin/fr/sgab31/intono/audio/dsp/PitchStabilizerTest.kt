package fr.sgab31.intono.audio.dsp

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PitchStabilizerTest {
    @Test fun `stable repeated pitch becomes stable`() {
        val stabilizer = PitchStabilizer()
        stabilizer.accept(0, 440.0, .95f, .1)
        stabilizer.accept(50, 440.2, .95f, .1)
        val result = stabilizer.accept(100, 439.8, .95f, .1)!!
        assertTrue(result.stable)
    }

    @Test fun `wide pitch dispersion is not stable`() {
        val stabilizer = PitchStabilizer()
        stabilizer.accept(0, 440.0, .95f, .1)
        stabilizer.accept(50, 450.0, .95f, .1)
        val result = stabilizer.accept(100, 430.0, .95f, .1)!!
        assertFalse(result.stable)
    }

    @Test fun `low confidence and octave jump are rejected`() {
        val stabilizer = PitchStabilizer()
        assertNull(stabilizer.accept(0, 440.0, .5f, .1))
        stabilizer.accept(10, 440.0, .95f, .1)
        assertNull(stabilizer.accept(20, 880.0, .95f, .1))
    }

    @Test fun `persistent octave change is eventually accepted`() {
        val stabilizer = PitchStabilizer()
        stabilizer.accept(0, 440.0, .95f, .1)
        assertNull(stabilizer.accept(20, 880.0, .95f, .1))
        assertNull(stabilizer.accept(40, 880.0, .95f, .1))
        assertTrue(stabilizer.accept(60, 880.0, .95f, .1) != null)
    }
}
