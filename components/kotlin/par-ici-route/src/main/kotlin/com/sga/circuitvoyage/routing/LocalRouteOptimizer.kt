package com.sga.circuitvoyage.routing

import com.sga.circuitvoyage.geocoding.GeoPoint
import kotlin.math.cos
import kotlin.math.sqrt

class LocalRouteOptimizer : RouteOptimizer {
    override suspend fun optimize(points: List<GeoPoint>, mode: DraftTravelMode): Result<List<Int>> = runCatching { optimizeIndexes(points) }

    internal fun optimizeIndexes(points: List<GeoPoint>): List<Int> {
        if (points.size <= 2) return points.indices.toList()
        val remaining = points.indices.drop(1).dropLast(1).toMutableSet()
        val route = mutableListOf(0)
        while (remaining.isNotEmpty()) {
            val current = route.last()
            val next = remaining.minBy { distance(points[current], points[it]) }
            route += next
            remaining -= next
        }
        route += points.lastIndex
        var improved = true
        while (improved) {
            improved = false
            for (start in 1 until route.lastIndex - 1) for (end in start + 1 until route.lastIndex) {
                val before = distance(points[route[start - 1]], points[route[start]]) + distance(points[route[end]], points[route[end + 1]])
                val after = distance(points[route[start - 1]], points[route[end]]) + distance(points[route[start]], points[route[end + 1]])
                if (after + 0.000001 < before) {
                    route.subList(start, end + 1).reverse()
                    improved = true
                }
            }
        }
        return route
    }

    private fun distance(a: GeoPoint, b: GeoPoint): Double {
        val latitude = Math.toRadians((a.latitude + b.latitude) / 2)
        val x = Math.toRadians(b.longitude - a.longitude) * cos(latitude)
        val y = Math.toRadians(b.latitude - a.latitude)
        return sqrt(x * x + y * y)
    }
}
