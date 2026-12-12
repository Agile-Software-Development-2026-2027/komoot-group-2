package com.myway.backend.service.exceptions;

public final class PointTooFarFromRoadException extends RoutingException {

    public PointTooFarFromRoadException() {
        super("A selected point is too far from any road or path. Pick a point closer to a road.");
    }

    /** @param pointLabel the point that is too far, e.g. "Checkpoint 2" or "The destination" */
    public PointTooFarFromRoadException(String pointLabel) {
        super(pointLabel + " is too far from any road or path. Pick a point closer to a road.");
    }
}