package com.myway.backend.service.route;

import com.myway.backend.dto.gpx.PointDTO;
import com.myway.backend.model.enums.Difficulty;
import com.myway.backend.model.enums.RouteCategory;
import com.myway.backend.util.GeoUtils;

import java.util.List;

/**
 * Determines route difficulty taking the route category, distance and elevation gain into account.
 * Thresholds match the frontend utility {@code route-difficulty.ts}.
 */
public final class RouteDifficultyCalculator {

    private static final double ELEVATION_NOISE_THRESHOLD_METERS = 3.0;

    private RouteDifficultyCalculator() {
    }

    /** Calculates difficulty from category, distance in metres and optional total ascent in metres. */
    public static Difficulty calculate(RouteCategory category, double distanceMeters, Double ascentMeters) {
        double safeDistance = Math.max(0.0, distanceMeters);
        double safeAscent = ascentMeters == null ? 0.0 : Math.max(0.0, ascentMeters);
        Thresholds thresholds = thresholdsFor(category);

        if (safeDistance >= thresholds.hardDistanceMeters || safeAscent >= thresholds.hardAscentMeters) {
            return Difficulty.HARD;
        }
        if (safeDistance >= thresholds.intermediateDistanceMeters || safeAscent >= thresholds.intermediateAscentMeters) {
            return Difficulty.MEDIUM;
        }
        return Difficulty.EASY;
    }

    /** Calculates difficulty directly from ordered GPX points (using distanceMeters if already known). */
    public static Difficulty calculate(RouteCategory category, Double distanceMeters, List<PointDTO> points) {
        double effectiveDistance = distanceMeters != null ? distanceMeters : computeDistanceMeters(points);
        double ascentMeters = computeAscentMeters(points);
        return calculate(category, effectiveDistance, ascentMeters);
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
            return new Thresholds(7_000, 15_000, 250, 700);
        }
        return switch (category) {
            case WALKING -> new Thresholds(4_000, 10_000, 100, 300);
            case HIKING -> new Thresholds(7_000, 15_000, 250, 700);
            case RUNNING -> new Thresholds(5_000, 15_000, 150, 450);
            case CYCLING -> new Thresholds(25_000, 60_000, 300, 900);
        };
    }

    private record Thresholds(
            double intermediateDistanceMeters,
            double hardDistanceMeters,
            double intermediateAscentMeters,
            double hardAscentMeters
    ) {
    }
}
