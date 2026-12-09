package com.myway.backend.service.route;

import com.myway.backend.dto.gpx.PointDTO;
import com.myway.backend.model.enums.Difficulty;
import com.myway.backend.model.enums.RouteCategory;
import com.myway.backend.util.GeoUtils;

import java.util.List;

/**
 * Determines route difficulty taking the route category, distance, elevation gain and estimated
 * duration into account. Thresholds match the frontend utility {@code route-difficulty.ts}.
 */
public final class RouteDifficultyCalculator {

    private static final double ELEVATION_NOISE_THRESHOLD_METERS = 3.0;

    private RouteDifficultyCalculator() {
    }

    /** Calculates difficulty from category, distance (metres) and optional ascent (metres). */
    public static Difficulty calculate(RouteCategory category, double distanceMeters, Double ascentMeters) {
        return calculate(category, distanceMeters, ascentMeters, null);
    }

    /**
     * Calculates difficulty from category, distance (metres), optional ascent (metres)
     * and optional estimated duration (minutes).
     */
    public static Difficulty calculate(RouteCategory category,
                                       Double distanceMeters,
                                       Double ascentMeters,
                                       Integer estimatedTimeInMinutes) {
        Double safeDistance = distanceMeters == null ? null : Math.max(0.0, distanceMeters);
        Double safeAscent = ascentMeters == null ? null : Math.max(0.0, ascentMeters);
        Double safeHours = estimatedTimeInMinutes == null ? null : Math.max(0.0, estimatedTimeInMinutes) / 60.0;
        Thresholds thresholds = thresholdsFor(category);

        if (isAbove(safeDistance, thresholds.hardDistanceMeters)
                || isAbove(safeAscent, thresholds.hardAscentMeters)
                || isAbove(safeHours, thresholds.hardDurationHours)) {
            return Difficulty.HARD;
        }
        if (isAbove(safeDistance, thresholds.intermediateDistanceMeters)
                || isAbove(safeAscent, thresholds.intermediateAscentMeters)
                || isAbove(safeHours, thresholds.intermediateDurationHours)) {
            return Difficulty.MEDIUM;
        }
        return Difficulty.EASY;
    }

    /** Calculates difficulty directly from ordered GPX points (using distance/time if already known). */
    public static Difficulty calculate(RouteCategory category,
                                       Double distanceMeters,
                                       Integer estimatedTimeInMinutes,
                                       List<PointDTO> points) {
        double effectiveDistance = distanceMeters != null ? distanceMeters : computeDistanceMeters(points);
        double ascentMeters = computeAscentMeters(points);
        return calculate(category, effectiveDistance, ascentMeters, estimatedTimeInMinutes);
    }

    /** Convenience overload without explicit duration. */
    public static Difficulty calculate(RouteCategory category, Double distanceMeters, List<PointDTO> points) {
        return calculate(category, distanceMeters, null, points);
    }

    private static boolean isAbove(Double value, double limit) {
        return value != null && value > limit;
    }

    static double computeDistanceMeters(List<PointDTO> points) {
        if (points == null || points.size() < 2) {
            return 0.0;
        }
        double total = 0.0;
        for (int i = 0; i < points.size() - 1; i++) {
            PointDTO a = points.get(i);
            PointDTO b = points.get(i + 1);
            total += GeoUtils.haversineMeters(a.getLatitude(), a.getLongitude(), b.getLatitude(), b.getLongitude());
        }
        return total;
    }

    static double computeAscentMeters(List<PointDTO> points) {
        if (points == null || points.isEmpty()) {
            return 0.0;
        }
        double ascent = 0.0;
        Double reference = null;
        for (PointDTO point : points) {
            Double ele = point.getElevation();
            if (ele == null || !Double.isFinite(ele)) {
                continue;
            }
            if (reference == null) {
                reference = ele;
                continue;
            }
            double diff = ele - reference;
            if (Math.abs(diff) >= ELEVATION_NOISE_THRESHOLD_METERS) {
                if (diff > 0) {
                    ascent += diff;
                }
                reference = ele;
            }
        }
        return ascent;
    }

    private static Thresholds thresholdsFor(RouteCategory category) {
        if (category == null) {
            return new Thresholds(8_000, 15_000, 300, 700, 2.0, 4.0);
        }
        return switch (category) {
            case WALKING -> new Thresholds(4_000, 10_000, 100, 300, 1.0, 2.5);
            case HIKING -> new Thresholds(8_000, 15_000, 300, 700, 2.0, 4.0);
            case RUNNING -> new Thresholds(5_000, 15_000, 150, 450, 1.0, 2.0);
            case CYCLING -> new Thresholds(25_000, 60_000, 300, 900, 2.0, 4.0);
        };
    }

    private record Thresholds(
            double intermediateDistanceMeters,
            double hardDistanceMeters,
            double intermediateAscentMeters,
            double hardAscentMeters,
            double intermediateDurationHours,
            double hardDurationHours
    ) {
    }
}
