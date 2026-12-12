package com.myway.backend.dto.routing;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/** The stops of a route in travel order: start, checkpoints, destination. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RoutingPointsRequestDTO {

    /** Start + up to 8 checkpoints + destination. */
    public static final int MAX_POINTS = 10;

    @NotNull
    @Size(min = 2, max = MAX_POINTS)
    @Valid
    private List<@NotNull RoutingPointDTO> points;
}