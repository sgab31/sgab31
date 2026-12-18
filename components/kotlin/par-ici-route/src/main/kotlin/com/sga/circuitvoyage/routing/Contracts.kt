package com.sga.circuitvoyage.routing

import com.sga.circuitvoyage.geocoding.GeoPoint

enum class DraftTravelMode { WALK, DRIVE }
interface RouteOptimizer { suspend fun optimize(points: List<GeoPoint>, mode: DraftTravelMode): Result<List<Int>> }
