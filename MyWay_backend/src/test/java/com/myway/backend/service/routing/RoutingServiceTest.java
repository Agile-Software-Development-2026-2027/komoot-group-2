package com.myway.backend.service.routing;

import com.myway.backend.dto.routing.RoutingRequestDTO;
import com.myway.backend.dto.routing.RoutingResponseDTO;
import com.myway.backend.graph.RoadGraph;
import com.myway.backend.graph.RoadGraphLoader;
import com.myway.backend.graph.RoadNetwork;
import com.myway.backend.graph.SegmentGrid;
import com.myway.backend.graph.TestRoadGraphs;
import com.myway.backend.service.exceptions.PointTooFarFromRoadException;
import com.myway.backend.util.GeoUtils;
import com.myway.backend.util.GeoUtils.GeoPoint;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RoutingServiceTest {

    private final RoadGraph graph = TestRoadGraphs.build(
            new double[][]{{41.000, 16.000}, {41.000, 16.010}, {41.000, 16.020}},
            new int[][]{{0, 1}, {1, 2}});
    private final RoadGraphLoader loader = mock(RoadGraphLoader.class);
    private final RoutingService service = new RoutingService(loader);

    @BeforeEach
    void setUp() {
        when(loader.getNetwork()).thenReturn(new RoadNetwork(graph, new SegmentGrid(graph, 1)));
    }

    @Test
    void routeStartsAndEndsExactlyOnTheClickedPoints() {
        RoutingResponseDTO route = service.findRoute(request(41.0005, 16.005, 41.0005, 16.015));

        List<GeoPoint> points = route.getPoints();
        assertEquals(new GeoPoint(41.0005, 16.005), points.getFirst());
        assertEquals(new GeoPoint(41.0005, 16.015), points.getLast());
        assertEquals(5, points.size());

        double connector = GeoUtils.haversineMeters(41.0005, 16.005, 41.000, 16.005);
        double onRoad = GeoUtils.haversineMeters(41.000, 16.005, 41.000, 16.015);
        assertEquals(2 * connector + onRoad, route.getDistanceMeters(), 1);
        assertEquals(route.getDistanceMeters() * 0.9, route.getDurationSeconds(), 0.01);
    }

    @Test
    void pointTooFarFromAnyRoadIsRejected() {
        PointTooFarFromRoadException e = assertThrows(PointTooFarFromRoadException.class,
                () -> service.findRoute(request(41.100, 16.005, 41.000, 16.015)));

        assertTrue(e.getMessage().startsWith("The starting point is too far"));
    }

    @Test
    void routePassesThroughTheCheckpointBetweenStartAndDestination() {
        GeoPoint start = new GeoPoint(41.0005, 16.005);
        GeoPoint checkpoint = new GeoPoint(41.0005, 16.012);
        GeoPoint destination = new GeoPoint(41.0005, 16.018);

        RoutingResponseDTO route = service.findRoute(List.of(start, checkpoint, destination));

        List<GeoPoint> points = route.getPoints();
        assertEquals(start, points.getFirst());
        assertEquals(destination, points.getLast());
        int checkpointIndex = points.indexOf(checkpoint);
        assertTrue(checkpointIndex > 0 && checkpointIndex < points.size() - 1);

        // The road is left and joined again at the checkpoint: 4 connectors in total
        double connector = GeoUtils.haversineMeters(41.0005, 16.005, 41.000, 16.005);
        double onRoad = GeoUtils.haversineMeters(41.000, 16.005, 41.000, 16.018);
        assertEquals(4 * connector + onRoad, route.getDistanceMeters(), 1);
    }

    @Test
    void checkpointTooFarFromAnyRoadIsRejectedWithItsNumber() {
        List<GeoPoint> stops = List.of(
                new GeoPoint(41.0005, 16.005),
                new GeoPoint(41.100, 16.010),
                new GeoPoint(41.0005, 16.015));

        PointTooFarFromRoadException e = assertThrows(PointTooFarFromRoadException.class,
                () -> service.findRoute(stops));

        assertTrue(e.getMessage().startsWith("Checkpoint 1 is too far"));
    }

    @Test
    void destinationTooFarFromAnyRoadIsRejected() {
        List<GeoPoint> stops = List.of(
                new GeoPoint(41.0005, 16.005),
                new GeoPoint(41.0005, 16.010),
                new GeoPoint(41.100, 16.015));

        PointTooFarFromRoadException e = assertThrows(PointTooFarFromRoadException.class,
                () -> service.findRoute(stops));

        assertTrue(e.getMessage().startsWith("The destination is too far"));
    }

    @Test
    void stopsAreNamedAsTheUserSeesThem() {
        assertEquals("The starting point", RoutingService.pointLabel(0, 4));
        assertEquals("Checkpoint 1", RoutingService.pointLabel(1, 4));
        assertEquals("Checkpoint 2", RoutingService.pointLabel(2, 4));
        assertEquals("The destination", RoutingService.pointLabel(3, 4));
    }

    private static RoutingRequestDTO request(double fromLat, double fromLon, double toLat, double toLon) {
        return RoutingRequestDTO.builder().fromLat(fromLat).fromLon(fromLon).toLat(toLat).toLon(toLon).build();
    }
}