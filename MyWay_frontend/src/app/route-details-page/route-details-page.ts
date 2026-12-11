import { HttpErrorResponse } from '@angular/common/http';
import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { API_BASE_URL } from '../config/api.config';
import { RouteDetails, RoutePublishingService } from '../services/route-publishing.service';
import { describeDifficultyForCategory, normalizeRouteDifficulty } from '../utils/route-difficulty';
import { formatDistance, formatDuration } from '../utils/route-stats';
import { AuthService } from '../services/auth.service';
import { GpxService, GpxWaypoint, RouteCategory } from '../services/gpx.service';
import { WaypointApiService } from '../services/waypoint-api.service';
import { createWaypointIcon } from '../italy-map/italy-map';
import { ThemeService } from '../services/theme.service';

const CATEGORY_COLORS: Record<string, string> = {
  hiking: '#10b981',
  cycling: '#2563eb',
  running: '#f97316',
  walking: '#8b5cf6',
};

@Component({
  selector: 'app-route-details-page',
  imports: [RouterLink],
  templateUrl: './route-details-page.html',
  styleUrl: './route-details-page.css',
})
export class RouteDetailsPage implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLDivElement>;

  private readonly publishingService = inject(RoutePublishingService);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly gpxService = inject(GpxService);
  private readonly waypointApi = inject(WaypointApiService);
  private readonly themeService = inject(ThemeService);
  private routeId = 0;

  protected readonly isReporting = signal(false);

  protected readonly details = signal<RouteDetails | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  /** null = not loaded yet; an array (maybe empty) = loaded and shown on the map */
  protected readonly nearby = signal<GpxWaypoint[] | null>(null);
  protected readonly isLoadingNearby = signal(false);
  /** Set to false when the backend says the route is the user's own (403) */
  protected readonly canShowNearby = signal(true);
  protected readonly selectedWaypoint = signal<GpxWaypoint | null>(null);

  private map?: L.Map;
  private routeGroup?: L.FeatureGroup;
  private routePolyline?: L.Polyline;
  private waypointGroup?: L.FeatureGroup;
  private waypointMarkers: Array<{ wp: GpxWaypoint; marker: L.Marker }> = [];

  constructor() {
    effect(() => {
      this.themeService.routeColor();
      untracked(() => this.refreshRouteColor());
    });

    effect(() => {
      this.themeService.waypointColor();
      untracked(() => this.refreshWaypointColors());
    });

    const id = Number(this.activatedRoute.snapshot.paramMap.get('id'));
    if (!Number.isInteger(id) || id <= 0) {
      this.error.set('This route does not exist.');
      this.loading.set(false);
      return;
    }

    this.routeId = id;

    this.publishingService.getPublicRouteById(id).subscribe({
      next: (data) => {
        this.details.set(data);
        this.loading.set(false);
        this.drawRoute();
      },
      error: (err: unknown) => {
        this.loading.set(false);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.error.set('This route is not available anymore.');
        } else {
          this.error.set('Could not load the route. Try again later.');
        }
      },
    });
  }

  ngAfterViewInit(): void {
    this.map = L.map(this.mapContainer.nativeElement, { zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(this.map);
    this.map.setView([42.5, 12.5], 5);
    this.map.on('click', () => this.selectedWaypoint.set(null));

    // The data may have arrived before the map was created
    this.drawRoute();
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  /** Draws the route once both the map and the data are available. */
  private drawRoute(): void {
    const data = this.details();
    if (!this.map || !data || data.points.length === 0) return;

    this.routeGroup?.remove();
    this.routeGroup = L.featureGroup().addTo(this.map);

    const latLngs = data.points.map((p): L.LatLngTuple => [p.latitude, p.longitude]);
    const baseColor = CATEGORY_COLORS[data.route.category.toLowerCase()] ?? '#10b981';
    const color = this.themeService.resolveRouteColor(baseColor);

    this.routePolyline = L.polyline(latLngs, { color, weight: 5, opacity: 0.9, lineJoin: 'round' }).addTo(this.routeGroup);
    L.circleMarker(latLngs[0], { radius: 7, color: '#ffffff', weight: 2, fillColor: '#2e7d32', fillOpacity: 1 })
      .bindTooltip('Start')
      .addTo(this.routeGroup);
    L.circleMarker(latLngs[latLngs.length - 1], {
      radius: 7,
      color: '#ffffff',
      weight: 2,
      fillColor: '#c62828',
      fillOpacity: 1,
    })
      .bindTooltip('End')
      .addTo(this.routeGroup);

    this.map.fitBounds(this.routeGroup.getBounds(), { padding: [40, 40], maxZoom: 16 });
  }

  protected pictureSrc(): string | null {
    const url = this.details()?.route.pictureUrl;
    return url ? `${API_BASE_URL}${url}` : null;
  }

    protected toggleNearbyWaypoints(): void {
    if (this.nearby() !== null) {
      this.hideNearbyWaypoints();
    } else {
      this.showNearbyWaypoints();
    }
  }

  private showNearbyWaypoints(): void {
    if (this.isLoadingNearby()) return;
    this.isLoadingNearby.set(true);

    this.waypointApi.loadNearPublicRoute(this.routeId).subscribe({
      next: (list) => {
        this.isLoadingNearby.set(false);
        this.nearby.set(list);
        this.drawWaypoints(list);
      },
      error: (err: unknown) => {
        this.isLoadingNearby.set(false);
        let message = 'Could not load the nearby waypoints. Try again later.';
        if (err instanceof HttpErrorResponse) {
          if (err.status === 403) {
            this.canShowNearby.set(false);
            message = 'You cannot view nearby waypoints of your own route.';
          } else if (err.status === 404) {
            message = 'This route is not available anymore.';
          }
        }
        this.gpxService.showNotification({ type: 'error', message });
      },
    });
  }

  private hideNearbyWaypoints(): void {
    this.waypointGroup?.remove();
    this.waypointGroup = undefined;
    this.waypointMarkers = [];
    this.nearby.set(null);
    this.selectedWaypoint.set(null);
  }

  private drawWaypoints(list: GpxWaypoint[]): void {
    if (!this.map) return;
    this.waypointGroup?.remove();
    this.waypointGroup = L.featureGroup().addTo(this.map);
    this.waypointMarkers = [];
    const customColor = this.themeService.waypointColor();

    for (const wp of list) {
      const marker = L.marker([wp.lat, wp.lon], { icon: createWaypointIcon(wp, customColor) })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          this.selectedWaypoint.set(wp);
        })
        .addTo(this.waypointGroup);
      this.waypointMarkers.push({ wp, marker });
    }

    // Show the route together with its waypoints
    if (list.length > 0 && this.routeGroup) {
      const bounds = this.routeGroup.getBounds().extend(this.waypointGroup.getBounds());
      this.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    }
  }

  private refreshRouteColor(): void {
    const data = this.details();
    if (!data || !this.routePolyline) return;
    const baseColor = CATEGORY_COLORS[data.route.category.toLowerCase()] ?? '#10b981';
    this.routePolyline.setStyle({ color: this.themeService.resolveRouteColor(baseColor) });
  }

  private refreshWaypointColors(): void {
    const customColor = this.themeService.waypointColor();
    for (const { wp, marker } of this.waypointMarkers) {
      marker.setIcon(createWaypointIcon(wp, customColor));
    }
  }

  protected distanceText(): string {
    return formatDistance(this.details()?.route.distanceMeters ?? 0);
  }

  protected timeText(): string {
    return formatDuration((this.details()?.route.estimatedTimeInMinutes ?? 0) * 60);
  }

  protected difficultyLabel(): string {
    const raw = this.details()?.route.difficulty;
    return raw ? normalizeRouteDifficulty(raw) : '';
  }

  protected difficultyContext(): string | null {
    const route = this.details()?.route;
    if (!route) return null;
    const category = route.category.toLowerCase() as RouteCategory;
    return describeDifficultyForCategory(category, normalizeRouteDifficulty(route.difficulty));
  }

protected reportRoute(): void {
    if (this.isReporting()) return;

    if (!this.authService.isLoggedIn()) {
      this.gpxService.showNotification({
        type: 'error',
        message: 'Please log in to report a route.',
      });
      this.authService.requestLogin();
      return;
    }

    if (!window.confirm('Report this route as inappropriate or incorrect?')) return;

    this.isReporting.set(true);
    this.publishingService.reportRoute(this.routeId).subscribe({
      next: () => {
        this.isReporting.set(false);
        this.gpxService.showNotification({
          type: 'success',
          message: 'Thank you. The route was reported and is no longer visible to others.',
        });
        this.router.navigate(['/explore']);
      },
      error: (err: unknown) => {
        this.isReporting.set(false);
        let message = 'Could not report the route. Try again later.';
        if (err instanceof HttpErrorResponse) {
          if (err.status === 403) message = 'You cannot report your own route.';
          else if (err.status === 409) message = 'You have already reported this route.';
          else if (err.status === 404) message = 'This route is not available anymore.';
          else if (err.status === 401) return; // the interceptor opens the login popup
        }
        this.gpxService.showNotification({ type: 'error', message });
      },
    });
  }
}