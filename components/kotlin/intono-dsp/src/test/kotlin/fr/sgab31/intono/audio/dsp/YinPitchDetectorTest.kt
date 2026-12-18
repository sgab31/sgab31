package fr.sgab31.intono.audio.dsp

import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.sin

class YinPitchDetectorTest {
    @Test fun `detects A4 sine at both supported sample rates and buffers`() {
        listOf(44_100, 48_000).forEach { rate ->
            listOf(2048, 4096).forEach { size ->
                val samples = FloatArray(size) { index -> (0.7 * sin(2.0 * PI * 440.0 * index / rate)).toFloat() }
                val result = YinPitchDetector().detect(samples, rate)
                assertNotNull("rate=$rate size=$size", result)
                assertTrue("frequency=${result!!.frequencyHz}", kotlin.math.abs(result.frequencyHz - 440.0) < 1.0)
                assertTrue(result.confidence > 0.9f)
            }
        }
    }
}
