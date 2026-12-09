package com.myway.backend.service.route;

import com.myway.backend.dto.gpx.PointDTO;
import com.myway.backend.model.enums.Difficulty;
import com.myway.backend.model.enums.RouteCategory;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class RouteDifficultyCalculatorTest {

    @Test
    void calculate_usesCategorySpecificDistanceThresholds() {
        // 12 km flat: HARD for walking, MEDIUM for hiking/running, EASY for cycling
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.WALKING, 12_000, 50.0));
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.HIKING, 12_000, 50.0));
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.RUNNING, 12_000, 50.0));
        assertEquals(Difficulty.EASY, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 12_000, 50.0));

        // 45 km flat: MEDIUM for cycling, HARD for foot categories
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 45_000, 100.0));
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.HIKING, 45_000, 100.0));
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 65_000, 100.0));
    }

    @Test
    void calculate_upgradesDifficultyBasedOnCategoryAscentThresholds() {
        // Short 4 km route with 750 m climb: HARD for hiking, MEDIUM for cycling
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.HIKING, 4_000, 750.0));
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 4_000, 750.0));
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 4_000, 950.0));
    }

    @Test
    void calculate_upgradesDifficultyBasedOnCategoryDurationThresholds() {
        // Short 3 km flat route taking 150 min (2.5 h):
        // MEDIUM for hiking (> 2 h), HARD for running (> 2 h), MEDIUM for cycling (> 2 h)
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.HIKING, 3_000.0, 20.0, 150));
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.RUNNING, 3_000.0, 20.0, 150));
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 3_000.0, 20.0, 150));

        // 270 min (4.5 h): HARD for hiking and cycling (> 4 h)
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.HIKING, 3_000.0, 20.0, 270));
        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 3_000.0, 20.0, 270));

        // 90 min (1.5 h): MEDIUM for walking (> 1 h), EASY for hiking (<= 2 h)
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.WALKING, 3_000.0, 20.0, 90));
        assertEquals(Difficulty.EASY, RouteDifficultyCalculator.calculate(RouteCategory.HIKING, 3_000.0, 20.0, 90));
    }

    @Test
    void calculateFromPoints_computesAscentFromGpxPoints() {
        List<PointDTO> steepTrail = List.of(
                new PointDTO(40.0, 14.0, 100.0, null),
                new PointDTO(40.01, 14.0, 450.0, null),
                new PointDTO(40.02, 14.0, 900.0, null)
        );

        assertEquals(Difficulty.HARD, RouteDifficultyCalculator.calculate(RouteCategory.HIKING, 3_000.0, steepTrail));
        assertEquals(Difficulty.MEDIUM, RouteDifficultyCalculator.calculate(RouteCategory.CYCLING, 3_000.0, steepTrail));
    }
}
