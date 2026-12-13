import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ROUTE_POINTS, PlannedRoute, RoutePlannerService, RoutingResponse } from './route-planner.service';
import { GpxExportService } from './gpx-export.service';
import { GpxService } from './gpx.service';
import { ROUTING_ENDPOINT } from '../config/api.config';

const START = { lat: 41.8902, lon: 12.4922 };
const END = { lat: 41.9029, lon: 12.4534 };
const CHECKPOINT = { lat: 41.8986, lon: 12.4768 };

const RESPONSE: RoutingResponse = {
  points: [
    { latitude: 41.8902, longitude: 12.4922 },
    { latitude: 41.895, longitude: 12.47 },
    { latitude: 41.9029, longitude: 12.4534 },
  ],
  distanceMeters: 4093.9,
  durationSeconds: 3684.5,
};

const ROUTE: PlannedRoute = {
  points: [
    { lat: 41.8902, lon: 12.4922 },
    { lat: 41.895, lon: 12.47 },
    { lat: 41.9029, lon: 12.4534 },
  ],
  distanceMeters: 4093.9,
  durationSeconds: 3684.5,
};

/** Body the backend expects for the given stops */
function bodyFor(...stops: { lat: number; lon: number }[]) {
  return { points: stops.map((p) => ({ latitude: p.lat, longitude: p.lon })) };
}

describe('RoutePlannerService', () => {
  let service: RoutePlannerService;
  let http: HttpTestingController;
  let gpxExportService: GpxExportService;
  let gpxService: GpxService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(RoutePlannerService);
    http = TestBed.inject(HttpTestingController);
    gpxExportService = TestBed.inject(GpxExportService);
    gpxService = TestBed.inject(GpxService);
  });

  afterEach(() => http.verify());

  function selectStartAndEnd() {
    service.selectPoint(START);
    service.selectPoint(END);
  }

  function expectRoutingRequest() {
    return http.expectOne((req) => req.url === ROUTING_ENDPOINT);
  }

  /** Selects start and destination and answers the backend request with RESPONSE. */
  function planRoute() {
    selectStartAndEnd();
    expectRoutingRequest().flush(RESPONSE);
  }

  /** Plans START -> END, then adds CHECKPOINT and answers the backend request. */
  function planRouteWithCheckpoint() {
    planRoute();
    service.selectPoint(CHECKPOINT);
    expectRoutingRequest().flush(RESPONSE);
  }

  it('should set the start on the first click without calling the backend', () => {
    service.selectPoint(START);

    expect(service.start()).toEqual(START);
    expect(service.end()).toBeNull();
    http.expectNone(() => true);
  });

  it('should ask the backend for the route on the second click', () => {
    selectStartAndEnd();

    const req = expectRoutingRequest();
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(bodyFor(START, END));
    expect(service.end()).toEqual(END);
    expect(service.loading()).toBe(true);

    req.flush(RESPONSE);
    expect(service.loading()).toBe(false);
  });

  it('should show the route returned by the backend and make it exportable', () => {
    planRoute();

    expect(service.route()).toEqual(ROUTE);
    const exported = gpxExportService.route();
    expect(exported.points).toEqual(ROUTE.points);
    expect(exported.waypoints).toEqual([
      { ...START, name: 'Start' },
      { ...END, name: 'Destination' },
    ]);
  });

  it('should show the backend error message and drop the invalid destination', () => {
    const notifySpy = vi.spyOn(gpxService, 'showNotification');
    selectStartAndEnd();

    const message = 'The destination is too far from any road or path. Pick a point closer to a road.';
    expectRoutingRequest().flush({ message }, { status: 422, statusText: 'Unprocessable Content' });

    expect(notifySpy).toHaveBeenCalledWith({ type: 'error', message });
    expect(service.loading()).toBe(false);
    expect(service.route()).toBeNull();
    expect(service.start()).toEqual(START);
    expect(service.end()).toBeNull();
  });

  it('should say the routing service is unreachable when the backend does not answer', () => {
    const notifySpy = vi.spyOn(gpxService, 'showNotification');
    selectStartAndEnd();

    expectRoutingRequest().error(new ProgressEvent('error'), { status: 0 });

    expect(notifySpy).toHaveBeenCalledWith({
      type: 'error',
      message: 'The routing service is unreachable. Check that the backend is running and try again.',
    });
  });

  it('should add a further click as a checkpoint just before the destination', () => {
    planRoute();

    service.selectPoint(CHECKPOINT);

    expect(service.points()).toEqual([START, CHECKPOINT, END]);
    expect(service.checkpoints()).toEqual([CHECKPOINT]);
    const req = expectRoutingRequest();
    expect(req.request.body).toEqual(bodyFor(START, CHECKPOINT, END));
    req.flush(RESPONSE);

    expect(gpxExportService.route().waypoints).toEqual([
      { ...START, name: 'Start' },
      { ...CHECKPOINT, name: 'Checkpoint 1' },
      { ...END, name: 'Destination' },
    ]);
  });

  it('should undo an invalid checkpoint and keep the last valid route', () => {
    const notifySpy = vi.spyOn(gpxService, 'showNotification');
    planRoute();
    const validRoute = service.route();

    service.selectPoint(CHECKPOINT);
    const message = 'Checkpoint 1 is too far from any road or path. Pick a point closer to a road.';
    expectRoutingRequest().flush({ message }, { status: 422, statusText: 'Unprocessable Content' });

    expect(service.points()).toEqual([START, END]);
    expect(service.route()).toBe(validRoute);
    expect(notifySpy).toHaveBeenCalledWith({ type: 'error', message });
  });

  it('should swap two points and recalculate the route', () => {
    planRouteWithCheckpoint();

    service.swapPoints(1, 2);

    expect(service.points()).toEqual([START, END, CHECKPOINT]);
    const req = expectRoutingRequest();
    expect(req.request.body).toEqual(bodyFor(START, END, CHECKPOINT));
    req.flush(RESPONSE);
  });

  it('should remove a checkpoint but never the start or the destination', () => {
    planRouteWithCheckpoint();

    service.removeCheckpoint(0);
    service.removeCheckpoint(2);
    http.expectNone(() => true);

    service.removeCheckpoint(1);
    expect(service.points()).toEqual([START, END]);
    expectRoutingRequest().flush(RESPONSE);
  });

  it('should refuse more points than the maximum', () => {
    const notifySpy = vi.spyOn(gpxService, 'showNotification');
    planRoute();
    for (let i = 2; i < MAX_ROUTE_POINTS; i++) {
      service.selectPoint({ lat: 41.89 + i / 1000, lon: 12.48 });
      expectRoutingRequest().flush(RESPONSE);
    }
    expect(service.points()).toHaveLength(MAX_ROUTE_POINTS);

    service.selectPoint({ lat: 41.95, lon: 12.48 });

    expect(service.points()).toHaveLength(MAX_ROUTE_POINTS);
    expect(notifySpy).toHaveBeenCalledWith({
      type: 'error',
      message: `A route can have at most ${MAX_ROUTE_POINTS} points.`,
    });
    http.expectNone(() => true);
  });

  it('should ignore clicks while the route is being calculated', () => {
    selectStartAndEnd();
    const req = expectRoutingRequest();

    service.selectPoint(CHECKPOINT);

    expect(service.points()).toEqual([START, END]);
    req.flush(RESPONSE);
  });

  it('should cancel a pending request when the route is cleared', () => {
    selectStartAndEnd();
    const req = expectRoutingRequest();

    service.clear();

    expect(req.cancelled).toBe(true);
    expect(service.loading()).toBe(false);
    expect(service.points()).toEqual([]);
  });

  it('should clear the exported route only while it is still the planned one', () => {
    planRoute();
    service.clear();
    expect(gpxExportService.hasRoute()).toBe(false);

    planRoute();
    gpxExportService.setPoints([{ lat: 40, lon: 15 }], 'Uploaded GPX');
    service.clear();
    expect(gpxExportService.route().name).toBe('Uploaded GPX');
  });

  it('should download the planned route as GPX', () => {
    const downloadSpy = vi.spyOn(gpxExportService, 'downloadGpx').mockReturnValue('<gpx></gpx>');
    planRoute();

    service.exportGpx();

    expect(downloadSpy).toHaveBeenCalledWith(undefined, gpxExportService.route());
  });
});