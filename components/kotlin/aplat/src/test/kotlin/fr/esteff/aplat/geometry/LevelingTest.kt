package fr.esteff.aplat.geometry

import kotlin.test.Test
import kotlin.test.assertEquals

class LevelingTest {
    @Test
    fun `raises every wheel to the highest contact point`() {
        val result = Leveling.requiredLifts(
            WheelHeights(42.0, 31.0, 18.0, 5.0),
        )

        assertEquals(WheelLifts(0.0, 11.0, 24.0, 37.0), result)
    }

    @Test
    fun `flat terrain needs no lift`() {
        val result = Leveling.requiredLifts(WheelHeights(12.0, 12.0, 12.0, 12.0))
        assertEquals(WheelLifts(0.0, 0.0, 0.0, 0.0), result)
    }
}
