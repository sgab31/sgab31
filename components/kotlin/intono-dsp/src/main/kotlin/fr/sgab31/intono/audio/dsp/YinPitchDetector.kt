package fr.sgab31.intono.audio.dsp

import kotlin.math.max

class YinPitchDetector(private val threshold: Double = 0.15) {
    data class Detection(val frequencyHz: Double, val confidence: Float)

    fun detect(samples: FloatArray, sampleRate: Int): Detection? {
        if (samples.size < 4 || sampleRate <= 0) return null
        val half = samples.size / 2
        val difference = DoubleArray(half)
        for (tau in 1 until half) {
            var sum = 0.0
            for (index in 0 until half) {
                val delta = samples[index] - samples[index + tau]
                sum += delta * delta
            }
            difference[tau] = sum
        }

        val normalized = cumulativeMeanNormalizedDifference(difference)
        val tau = absoluteThreshold(normalized) ?: return null
        val refinedTau = parabolicInterpolation(normalized, tau)
        if (refinedTau <= 0.0) return null
        return Detection(
            frequencyHz = sampleRate / refinedTau,
            confidence = (1.0 - normalized[tau]).coerceIn(0.0, 1.0).toFloat(),
        )
    }

    private fun cumulativeMeanNormalizedDifference(difference: DoubleArray): DoubleArray {
        val normalized = DoubleArray(difference.size)
        normalized[0] = 1.0
        var runningSum = 0.0
        for (tau in 1 until difference.size) {
            runningSum += difference[tau]
            normalized[tau] = if (runningSum == 0.0) 1.0 else difference[tau] * tau / runningSum
        }
        return normalized
    }

    private fun absoluteThreshold(normalized: DoubleArray): Int? {
        var tau = 2
        while (tau < normalized.size) {
            if (normalized[tau] < threshold) {
                while (tau + 1 < normalized.size && normalized[tau + 1] < normalized[tau]) tau++
                return tau
            }
            tau++
        }
        return null
    }

    private fun parabolicInterpolation(values: DoubleArray, index: Int): Double {
        val left = max(1, index - 1)
        val right = minOf(values.lastIndex, index + 1)
        if (left == index || right == index) return index.toDouble()
        val denominator = 2.0 * (2.0 * values[index] - values[right] - values[left])
        return if (denominator == 0.0) index.toDouble()
        else index + (values[right] - values[left]) / denominator
    }
}
