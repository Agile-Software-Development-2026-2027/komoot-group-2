package com.myway.backend.service.routing;

import com.myway.backend.dto.routing.RoutingRequestDTO;
import com.myway.backend.dto.routing.RoutingResponseDTO;
import com.myway.backend.graph.PathFinder;
import com.myway.backend.graph.RoadGraph;
import com.myway.backend.graph.RoadGraphLoader;
import com.myway.backend.graph.RoadNetwork;
import com.myway.backend.graph.RoadPath;
import com.myway.backend.graph.RoadSnap;
import com.myway.backend.service.exceptions.NoRouteFoundException;
import com.myway.backend.service.exceptions.PointTooFarFromRoadException;
import com.myway.backend.util.GeoUtils;
import com.myway.backend.util.GeoUtils.GeoPoint;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class RoutingService {

    private static final double MAX_SNAP_DISTANCE_METERS = 1000;
    private static final double SAME_POINT_METERS = 0.1;
    private static final double WALKING_SPEED_METERS_PER_SECOND = 4.0 * 1000 / 3600;

    private final RoadGraphLoader roadGraphLoader;

    /** Route between two points (used by the GET endpoint). */
    public RoutingResponseDTO findRoute(RoutingRequestDTO request) {
        return findRoute(List.of(
                new GeoPoint(request.getFromLat(), request.getFromLon()),
                new GeoPoint(request.getToLat(), request.getToLon())));
    }

    /**
     * Route that passes through the stops in the given order: the first stop is the start,
     * the last one is the destination and the others are checkpoints.
     */
    public RoutingResponseDTO findRoute(List<GeoPoint> stops) {
        RoadNetwork network = roadGraphLoader.getNetwork();
        RoadGraph graph = network.graph();

        // Every stop is checked before any search, so an invalid stop is reported at once
        List<RoadSnap> snaps = new ArrayList<>();
        for (int i = 0; i < stops.size(); i++) {
            GeoPoint stop = stops.get(i);
            snaps.add(snap(network, stop.latitude(), stop.longitude(), pointLabel(i, stops.size())));
        }

        List<GeoPoint> points = new ArrayList<>();
        double distance = 0;
        for (int i = 0; i < stops.size() - 1; i++) {
            GeoPoint from = stops.get(i);
            GeoPoint to = stops.get(i + 1);
            RoadSnap start = snaps.get(i);
            RoadSnap destination = snaps.get(i + 1);
            RoadPath path = PathFinder.find(graph, start, destination).orElseThrow(NoRouteFoundException::new);

            addPoint(points, from.latitude(), from.longitude());
            addPoint(points, start.latitude(), start.longitude());
            for (int node : path.nodes()) {
                addPoint(points, graph.latitude(node), graph.longitude(node));
            }
            addPoint(points, destination.latitude(), destination.longitude());
            addPoint(points, to.latitude(), to.longitude());

            distance += start.distanceMeters() + path.lengthMeters() + destination.distanceMeters();
        }

        return RoutingResponseDTO.builder()
                .points(points)
                .distanceMeters(distance)
                .durationSeconds(distance / WALKING_SPEED_METERS_PER_SECOND)
                .build();
    }

    /** Name of a stop as the user sees it: the start, "Checkpoint 1", "Checkpoint 2", ..., the destination. */
    static String pointLabel(int index, int count) {
        if (index == 0) {
            return "The starting point";
        }
        if (index == count - 1) {
            return "The destination";
        }
        return "Checkpoint " + index;
    }

    private static RoadSnap snap(RoadNetwork network, double latitude, double longitude, String label) {
        return network.grid().nearest(latitude, longitude, MAX_SNAP_DISTANCE_METERS)
                .orElseThrow(() -> new PointTooFarFromRoadException(label));
    }

    private static void addPoint(List<GeoPoint> points, double latitude, double longitude) {
        if (!points.isEmpty()) {
            GeoPoint last = points.getLast();
            if (GeoUtils.haversineMeters(last.latitude(), last.longitude(), latitude, longitude) < SAME_POINT_METERS) {
                return;
            }
        }
        points.add(new GeoPoint(latitude, longitude));
    }
}