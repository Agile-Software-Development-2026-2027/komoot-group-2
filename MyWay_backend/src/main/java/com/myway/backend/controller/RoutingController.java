package com.myway.backend.controller;

import com.myway.backend.dto.routing.RoutingPointsRequestDTO;
import com.myway.backend.dto.routing.RoutingRequestDTO;
import com.myway.backend.dto.routing.RoutingResponseDTO;
import com.myway.backend.service.routing.RoutingService;
import com.myway.backend.util.GeoUtils.GeoPoint;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/routing")
@RequiredArgsConstructor
public class RoutingController {

    private final RoutingService routingService;

    @GetMapping
    public ResponseEntity<RoutingResponseDTO> route(@Valid @ModelAttribute RoutingRequestDTO request) {
        return ResponseEntity.ok(routingService.findRoute(request));
    }

    /** Route through all the points in the given order (start, checkpoints, destination). */
    @PostMapping
    public ResponseEntity<RoutingResponseDTO> routeThrough(@Valid @RequestBody RoutingPointsRequestDTO request) {
        List<GeoPoint> stops = request.getPoints().stream()
                .map(p -> new GeoPoint(p.getLatitude(), p.getLongitude()))
                .toList();
        return ResponseEntity.ok(routingService.findRoute(stops));
    }
}