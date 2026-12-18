package com.sga.circuitvoyage.routing

import com.sga.circuitvoyage.geocoding.GeoPoint
import org.junit.Assert.assertEquals
import org.junit.Test

class LocalRouteOptimizerTest {
    @Test fun `keeps endpoints and orders nearby intermediate stops`() {
        val points = listOf(GeoPoint(0.0, 0.0), GeoPoint(0.0, 3.0), GeoPoint(0.0, 1.0), GeoPoint(0.0, 4.0))
        assertEquals(listOf(0, 2, 1, 3), LocalRouteOptimizer().optimizeIndexes(points))
    }
}
