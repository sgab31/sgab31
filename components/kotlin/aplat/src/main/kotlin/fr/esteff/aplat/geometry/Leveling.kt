package fr.esteff.aplat.geometry

/** A measured wheel contact height relative to an arbitrary local origin. */
data class WheelHeights(
    val frontLeftMm: Double,
    val frontRightMm: Double,
    val rearLeftMm: Double,
    val rearRightMm: Double,
)

/** Lift required at each wheel when material may be added but ground is not removed. */
data class WheelLifts(
    val frontLeftMm: Double,
    val frontRightMm: Double,
    val rearLeftMm: Double,
    val rearRightMm: Double,
)

object Leveling {
    fun requiredLifts(heights: WheelHeights): WheelLifts {
        val target = maxOf(
            heights.frontLeftMm,
            heights.frontRightMm,
            heights.rearLeftMm,
            heights.rearRightMm,
        )
        return WheelLifts(
            frontLeftMm = target - heights.frontLeftMm,
            frontRightMm = target - heights.frontRightMm,
            rearLeftMm = target - heights.rearLeftMm,
            rearRightMm = target - heights.rearRightMm,
        )
    }
}
