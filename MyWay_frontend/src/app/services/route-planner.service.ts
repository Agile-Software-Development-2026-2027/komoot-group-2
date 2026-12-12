import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { ROUTING_ENDPOINT } from '../config/api.config';
import { GpxExportService, RouteData } from './gpx-export.service';
import { GpxService } from './gpx.service';

export interface LatLon {
  lat: number;
  lon: number;
}

export interface PlannedRoute {
  points: LatLon[];
  distanceMeters: number;
  durationSeconds: number;
}

export const ROUTE_NAME = 'MyWay Route';

/** Start + up to 8 checkpoints + destination (same limit as RoutingPointsRequestDTO.MAX_POINTS). */
export const MAX_ROUTE_POINTS = 10;

/** Route as the backend sends it (RoutingResponseDTO). */
export interface RoutingResponse {
  points: { latitude: number; longitude: number }[];
  distanceMeters: number;
  durationSeconds: number;
}

/** Name of a stop as the user sees it: Start, Checkpoint 1, Checkpoint 2, ..., Destination. */
export function routePointName(index: number, count: number): string {
  if (index === 0) return 'Start';
  if (index === count - 1) return 'Destination';
  return `Checkpoint ${index}`;
}

@Injectable({
  providedIn: 'root',
})
export class RoutePlannerService {
  private readonly http = inject(HttpClient);
  private readonly gpxExportService = inject(GpxExportService);
  private readonly gpxService = inject(GpxService);

  /** Stops of the route in travel order: start, checkpoints, destination. */
  readonly points = signal<LatLon[]>([]);
  readonly start = computed<LatLon | null>(() => this.points().at(0) ?? null);
  readonly end = computed<LatLon | null>(() => {
    const points = this.points();
    return points.length >= 2 ? points[points.length - 1] : null;
  });
  readonly checkpoints = computed<LatLon[]>(() => this.points().slice(1, -1));
  readonly route = signal<PlannedRoute | null>(null);
  readonly loading = signal(false);

  private request?: Subscription;
  /** The planned route as handed to GpxExportService, used for export and clearing. */
  private routeData?: RouteData;

  /**
   * Handles a click on the map: the first click sets the start, the second sets the destination,
   * every further click adds a checkpoint just before the destination. A new route starts with clear().
   */
  selectPoint(point: LatLon): void {
    if (this.loading()) return;
    const current = this.points();
    if (current.length === 0) {
      this.points.set([point]);
      return;
    }
    if (current.length >= MAX_ROUTE_POINTS) {
      this.gpxService.showNotification({
        type: 'error',
        message: `A route can have at most ${MAX_ROUTE_POINTS} points.`,
      });
      return;
    }
    const destinationIndex = current.length - 1;
    const next =
      current.length === 1
        ? [current[0], point]
        : [...current.slice(0, destinationIndex), point, current[destinationIndex]];
    this.changePoints(next);
  }

  /** Swaps two stops (e.g. a checkpoint with the next one) and recalculates the route. */
  swapPoints(index: number, otherIndex: number): void {
    const current = this.points();
    const isValid = (i: number) => Number.isInteger(i) && i >= 0 && i < current.length;
    if (this.loading() || !isValid(index) || !isValid(otherIndex) || index === otherIndex) return;
    const next = [...current];
    [next[index], next[otherIndex]] = [next[otherIndex], next[index]];
    this.changePoints(next);
  }

  /** Removes a checkpoint (the start and the destination are removed together with clear()). */
  removeCheckpoint(index: number): void {
    const current = this.points();
    if (this.loading() || index <= 0 || index >= current.length - 1) return;
    this.changePoints(current.filter((_, i) => i !== index));
  }

  /** Shows a route through the selected stops and makes it exportable as GPX. */
  setRoute(route: PlannedRoute): void {
    const stops = this.points();
    this.route.set(route);

    this.gpxExportService.setRoute({
      name: ROUTE_NAME,
      points: route.points,
      waypoints: stops.map((stop, i) => ({ ...stop, name: routePointName(i, stops.length) })),
    });
    this.routeData = this.gpxExportService.route();
  }

  /** Removes the points and the route, and cancels a pending request. */
  clear(): void {
    this.request?.unsubscribe();
    this.loading.set(false);
    this.points.set([]);
    this.route.set(null);

    // Only clear the exportable route if it is still ours (not a GPX loaded afterwards)
    if (this.routeData && this.gpxExportService.route() === this.routeData) {
      this.gpxExportService.clearRoute();
    }
    this.routeData = undefined;
  }

  /** Downloads the planned route as a GPX file. */
  exportGpx(): void {
    if (this.routeData) {
      this.gpxExportService.downloadGpx(undefined, this.routeData);
    }
  }

  /** Shows the new stops at once and asks for the route; if it fails, the previous stops come back. */
  private changePoints(next: LatLon[]): void {
    const previous = this.points();
    this.points.set(next);
    this.calculateRoute(next, previous);
  }

  private calculateRoute(points: LatLon[], previousPoints: LatLon[]): void {
    const body = { points: points.map((p) => ({ latitude: p.lat, longitude: p.lon })) };

    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.http.post<RoutingResponse>(ROUTING_ENDPOINT, body).subscribe({
      next: (response) => {
        this.loading.set(false);
        this.setRoute({
          points: response.points.map(({ latitude, longitude }) => ({ lat: latitude, lon: longitude })),
          distanceMeters: response.distanceMeters,
          durationSeconds: response.durationSeconds,
        });
      },
      // The change is undone: the last valid stops and route stay on the map
      error: (err: unknown) => {
        this.loading.set(false);
        this.points.set(previousPoints);
        this.gpxService.showNotification({ type: 'error', message: routingErrorMessage(err) });
      },
    });
  }
}

/** The backend explains routing failures (point too far from a road, no route, ...) in ErrorResponse.message. */
function routingErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse && err.status === 0) {
    return 'The routing service is unreachable. Check that the backend is running and try again.';
  }
  const message = err instanceof HttpErrorResponse ? (err.error as { message?: unknown } | null)?.message : null;
  return typeof message === 'string' && message ? message : 'Could not calculate the route. Please try again.';
}