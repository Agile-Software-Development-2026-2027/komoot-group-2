import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { Subscription, pairwise } from 'rxjs';
import * as L from 'leaflet';
import { WaypointApiService, NEARBY_RADIUS_KM } from '../services/waypoint-api.service';
import { LocationService } from '../services/location.service';
import { AuthService } from '../services/auth.service';
import { GpxService, ParsedGpx, GpxWaypoint, WaypointCategory, GpxTrack, RouteCategory, RouteDifficulty } from '../services/gpx.service';
import { WaypointPlacementService } from '../services/waypoint-placement.service';
import { TrackStyleHandler } from '../services/track-style-handler.service';
import { LatLon, PlannedRoute, RoutePlannerService, routePointName } from '../services/route-planner.service';import { SIDEBAR_MAP_OVERLAP_PX, SidebarService } from '../services/sidebar.service';
import { calculateRouteDifficulty } from '../utils/route-difficulty';
import { computeElevationStats, formatDistance, formatDuration } from '../utils/route-stats';
import { NearbyRoute, NEARBY_ROUTES_RADIUS_KM, RouteDetails, RoutePublishingService, RoutePoint } from '../services/route-publishing.service';
import { RouteFilterService } from '../services/route-filter.service';
import { evaluateTrack,evaluatePublicRoute,isAltitudeFilterActive,matchWaypoint ,type RouteFilters } from '../utils/route-filter';
import { type MapColorOption, ThemeService } from '../services/theme.service';
import { elevationGradientPieces, shadeColor } from '../utils/elevation-gradient';

L.Marker.prototype.options.icon = L.icon({
  iconUrl: 'leaflet/marker-icon.png',
  iconRetinaUrl: 'leaflet/marker-icon-2x.png',
  shadowUrl: 'leaflet/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const PEN_ICON = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 20h9" />
  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
</svg>`;

const LAYERS_ICON = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="m12 2 10 5-10 5L2 7Z" />
  <path d="m2 12 10 5 10-5" />
  <path d="m2 17 10 5 10-5" />
</svg>`;
const RADAR_ICON = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="12" cy="12" r="9" />
  <circle cx="12" cy="12" r="4.5" />
  <path d="M12 12 18.4 5.6" />
  <circle cx="12" cy="12" r="0.8" fill="currentColor" />
</svg>`;

const START_ICON = L.divIcon({
  className: 'route-marker route-marker-start',
  html: 'A',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

const END_ICON = L.divIcon({
  className: 'route-marker route-marker-end',
  html: 'B',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});


/** Numbered marker of a checkpoint of the planned route (1, 2, ...) */
function createCheckpointIcon(number: number): L.DivIcon {
  return L.divIcon({
    className: 'route-marker route-marker-checkpoint',
    html: String(number),
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

const CATEGORY_STYLES: Record<WaypointCategory, { svg: string; bgGradient: string; label: string }> = {
  'fountain': {
      label: 'Fountain',
      bgGradient: 'linear-gradient(135deg, #38bdf8, #0284c7)',//color:blue
      svg: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`,
    },
    'shelter': {
      label: 'Shelter',
      bgGradient: 'linear-gradient(135deg, #f59e0b, #d97706)',//color: amber
      svg: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
    },
    'panoramic view': {
      label: 'Panoramic view',
      bgGradient: 'linear-gradient(135deg, #a855f7, #7c3aed)',//color: purple
      svg: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/></svg>`,
    },
    'sanctuary': {
      label: 'Sanctuary',
      bgGradient: 'linear-gradient(135deg, #eab308, #ca8a04)', //color: yellow
      svg: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 22V8a2 2 0 0 0-2-2h-3V2h-2v4H8a2 2 0 0 0-2 2v14"/><path d="M4 22h16"/><path d="M10 14h4v8h-4z"/></svg>`,
    },
    'peak': {
      label: 'Peak',
      bgGradient: 'linear-gradient(135deg, #f87171, #dc2626)', //color: red
      svg: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 20 7-14 4 6 3-3 6 11H2z"/></svg>`,
    },
};

const AVAILABLE_CATEGORIES: WaypointCategory[] = [
  'fountain',
  'shelter',
  'panoramic view',
  'sanctuary',
  'peak',
];

export const ROUTE_CATEGORY_CONFIG: Record<RouteCategory, { label: string; defaultColor: string; speedKmH: number }> = {
  'hiking':  { label: 'Hiking',  defaultColor: '#10b981', speedKmH: 4.0 },
  'cycling': { label: 'Cycling', defaultColor: '#2563eb', speedKmH: 15.0 },
  'running': { label: 'Running', defaultColor: '#f97316', speedKmH: 9.0 },
  'walking': { label: 'Walking', defaultColor: '#8b5cf6', speedKmH: 4.5 },
};

function calculateTrackDistanceMeters(track: GpxTrack): number {
  let totalMeters = 0;
  for (const seg of track.segments) {
    for (let i = 0; i < seg.points.length - 1; i++) {
      const p1 = L.latLng(seg.points[i][0], seg.points[i][1]);
      const p2 = L.latLng(seg.points[i + 1][0], seg.points[i + 1][1]);
      totalMeters += p1.distanceTo(p2);
    }
  }
  return Math.round(totalMeters);
}

export function calculateEstimatedDuration(distanceMeters: number, category: RouteCategory): number {
  const speedKmH = ROUTE_CATEGORY_CONFIG[category]?.speedKmH ?? 4.0;
  const speedMetersPerSec = (speedKmH * 1000) / 3600;
  return Math.round(distanceMeters / speedMetersPerSec);
}

const DEFAULT_STYLE = {
  label: 'Waypoint',
  bgGradient: 'linear-gradient(135deg, #64748b, #334155)', //color: grey
  svg: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/></svg>`,
};
const PUBLIC_BG_GRADIENT = 'linear-gradient(135deg, #fb923c, #ea580c)'; //color: orange

export function createWaypointIcon(wp: GpxWaypoint, customColor?: MapColorOption | null): L.DivIcon {
  const primaryCat = wp.categories && wp.categories.length > 0 ? wp.categories[0] : null;
  const baseStyle = primaryCat ? CATEGORY_STYLES[primaryCat] : DEFAULT_STYLE;
  const isCustomOutlined = Boolean(customColor && wp.isPublic);

  let pinStyle: string;
  if (isCustomOutlined && customColor) {
    pinStyle = `background: #ffffff; border: 2.5px solid ${customColor.color}; color: ${customColor.color}; box-sizing: border-box;`;
  } else if (customColor) {
    pinStyle = `background: linear-gradient(135deg, ${customColor.color}, ${customColor.gradientEnd});`;
  } else {
    const defaultBackground = wp.isPublic ? PUBLIC_BG_GRADIENT : baseStyle.bgGradient;
    pinStyle = `background: ${defaultBackground};`;
  }

  const classes = `komoot-pin${wp.isPublic ? ' is-public' : ''}${isCustomOutlined ? ' is-outlined' : ''}`;
  return L.divIcon({
    className: 'custom-wp-pin',
    html: `
      <div class="${classes}" style="${pinStyle}" title="${wp.name || baseStyle.label}">
        <span class="komoot-pin-svg">${baseStyle.svg}</span>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}


/** Pin for the start of a public route: a drop in the category color with a winding path inside. */
export function createRouteStartIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'route-start-pin',
    html: `
      <svg viewBox="0 0 32 40" width="32" height="40" style="display:block; filter: drop-shadow(0 2px 3px rgba(0,0,0,0.35));">
        <path d="M16 1.5C8.5 1.5 2.5 7.5 2.5 15c0 10 13.5 23.5 13.5 23.5S29.5 25 29.5 15C29.5 7.5 23.5 1.5 16 1.5z"
              fill="${color}" stroke="#ffffff" stroke-width="2"/>
        <path d="M11.5 22.5C11.5 17 20.5 19 20.5 12" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="11.5" cy="22.5" r="2.6" fill="#ffffff"/>
        <circle cx="20.5" cy="11.5" r="2.6" fill="${color}" stroke="#ffffff" stroke-width="1.8"/>
      </svg>`,
    iconSize: [32, 40],
    iconAnchor: [16, 40],
    tooltipAnchor: [0, -36],
  });
}

interface MapStyle {
  id: string;
  label: string;
  url: string;
  attribution: string;
  maxZoom: number;
  maxNativeZoom?: number;
  subdomains?: string;
  swatch: string;
}

const MAP_STYLES: MapStyle[] = [
  {
    id: 'standard',
    label: 'Standard',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    swatch: 'linear-gradient(135deg, #aad3df 0%, #f2efe9 50%, #b5d29c 100%)',
  },
  {
    id: 'topo',
    label: 'Topo',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    maxZoom: 18,
    maxNativeZoom: 17,
    subdomains: 'abc',
    swatch: 'linear-gradient(135deg, #c8e0b4 0%, #e8d9b0 50%, #b99a6b 100%)',
  },
  {
    id: 'satellite',
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    maxZoom: 18,
    swatch: 'linear-gradient(135deg, #1d3b2a 0%, #3d5a3a 50%, #1b3550 100%)',
  },
];

/** How long the camera must stay still before the area is loaded */
const CAMERA_IDLE_MS = 1000;
/** Radius of the area loaded around the center of the screen */
const EXPLORE_RADIUS_KM = 100;
/** How long the "nothing here" message stays on screen */
const NO_RESULTS_MESSAGE_MS = 3000;

@Component({
  selector: 'app-italy-map',
  imports: [],
  templateUrl: './italy-map.html',
  styleUrl: './italy-map.css',
})
export class ItalyMap implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer', { static: true })
  mapContainer!: ElementRef<HTMLDivElement>;

  private readonly gpxService = inject(GpxService);
  private readonly trackStyleHandler= inject(TrackStyleHandler);
  private readonly injector = inject(Injector);
  private readonly sidebar = inject(SidebarService);
  private readonly waypointApi = inject(WaypointApiService);
  private readonly location = inject(LocationService);
  private readonly auth = inject(AuthService);
  private readonly placement = inject(WaypointPlacementService);
  private readonly routeFilter = inject(RouteFilterService);
  protected readonly routePlanner = inject(RoutePlannerService);
  private readonly routePublishing = inject(RoutePublishingService);
  private readonly themeService = inject(ThemeService);

  /** When active, clicks on the map set the start and destination of a route */
  public readonly planningMode = signal(false);

    /** Start, Checkpoint 1, ..., Destination: used by the list of route points */
  protected readonly routePointName = routePointName;
    protected readonly routeHint = computed(() => {
    const route = this.routePlanner.route();
    if (this.routePlanner.loading()) return 'Calculating route…';
    if (route) {
      const summary = `${formatDistance(route.distanceMeters)} · ${formatDuration(route.durationSeconds)}`;
      return this.planningMode() ? `${summary} · Click on the map to add a checkpoint` : summary;
    }
    if (!this.routePlanner.start()) return 'Click on the map to set the starting point';
    if (!this.routePlanner.end()) return 'Click on the map to set the destination';
    return 'Click on the map to add a checkpoint';
  });

  private map?: L.Map;
  private baseLayer?: L.TileLayer;
  private currentStyleId = 'standard';
  private styleItems: { id: string; el: HTMLElement }[] = [];
  private stylePanel?: HTMLElement;
  private planButton?: HTMLAnchorElement;
  private filterButton?: HTMLAnchorElement;
  private plannedRouteGroup?: L.FeatureGroup; // start/end markers and planned route
  private routeLayer?: L.Polyline; // planned route line
  private routeSubscription?: Subscription;
  /** Start markers of the public routes near the user */
  private nearbyRouteLayer?: L.FeatureGroup;
  /** Pins of the nearby routes by route id, so a reported route can be removed */
  private readonly nearbyMarkers = new Map<number, L.Marker>();
  private nearbyRoutesSubscription?: Subscription;
    /** Nearby public routes, kept to apply the filters to their pins */
  private nearbyRoutes: NearbyRoute[] = [];
  /** Points of the public routes already downloaded: the elevation is only in the details */
  private readonly routePoints = new Map<number, RoutePoint[]>();
  private readonly requestedRoutePoints = new Set<number>();
  private readonly waypointMarkers = new Map<GpxWaypoint, { marker: L.Marker; layer: L.FeatureGroup }>();

  /** Full line of the public route the user clicked on */
  private publicRouteLayer?: L.FeatureGroup;
  private publicRouteLine?: L.Polyline;
  private publicRouteStartMarker?: L.Marker;
  private publicRouteCategory?: RouteCategory;
  private publicRouteRequest?: Subscription;

  private gpxLayerGroup?: L.FeatureGroup;
  /** Visible lines of each rendered GPX track (without the invisible click areas) */
  private readonly trackLines = new Map<GpxTrack, L.Polyline[]>();
   /** Slope level (0 to 1) of the lines drawn in shades, to recolor them when the track color changes */
  private readonly lineLevels = new WeakMap<L.Polyline, number>();
  /** Invisible click areas of each track, hidden together with the track by the filters */
  private readonly trackHitLines = new Map<GpxTrack, L.Polyline[]>();
  /** Small marker on the center of the radius filter */
  private centerMarker?: L.CircleMarker;
  //Blue circle around the center
  private radiusCircle?: L.Circle;
  private gpxSubscription?: Subscription;
  private styleSubscription?: Subscription;
  /** Public waypoints loaded from the backend (kept apart so loading a GPX file does not clear them) */
  private publicWaypointLayer?: L.FeatureGroup;
  private nearbySubscription?: Subscription;
  /** Ids of the public waypoints already on the map, so loading another area never duplicates them */
  private readonly loadedWaypointIds = new Set<number>();
  /** Timer that fires when the camera has been still for CAMERA_IDLE_MS */
  private idleTimer?: ReturnType<typeof setTimeout>;
  /** Center of the last area loaded, to skip a reload when the camera did not really move */
  private lastLoadedCenter?: L.LatLng;
  private exploreWaypointsSubscription?: Subscription;
  private exploreRoutesSubscription?: Subscription;
  /** Waypoints created by the user with "Add Waypoint" */
  private newWaypointLayer?: L.FeatureGroup;
  /** Marker that follows the mouse while a new waypoint is being placed */
  private ghostMarker?: L.Marker;
  private publishSubscription?: Subscription;

  // Italy Border [N - S - E - W]
  private readonly italyBounds = L.latLngBounds([36.4, 6.7], [47.1, 18.6]);

  ngAfterViewInit(): void {
    this.map = L.map(this.mapContainer.nativeElement, {
      zoomSnap: 0.25,
      zoomDelta: 1,
      minZoom: 5,
      maxZoom: 18,
      maxBounds: this.italyBounds.pad(0.5),
      maxBoundsViscosity: 0.8,
      zoomControl: false, // added below in the bottom-right corner, the top-left one is taken by the sidebar
    });

    // Default standard
    this.applyStyle(this.currentStyleId);

    // Zooming on Italy when open the website
    this.map.fitBounds(this.italyBounds, { padding: [10, 10] });

    // Bottom corners stack upwards: added first = lowest, so the zoom buttons end up above the tools
    this.addToolsControl();
    L.control.zoom({ position: 'topleft' }).addTo(this.map);

    // When click on the map the Map Style list will close; in planning mode it sets a route point
    this.map.on('click', (e: L.LeafletMouseEvent) => {
      if (this.placement.isPlacing()) {
        this.placeWaypoint(e.latlng);
        return;
      }
      this.toggleStylePanel(false);
      this.closeWaypointDetails();
      this.publicRouteLayer?.clearLayers();
      this.sidebar.clearPublicRoute();

      // Picking the center of the radius filter: the sidebar stays open
      if (this.routeFilter.pickingCenter()) {
        this.routeFilter.setCenter({ lat: e.latlng.lat, lon: e.latlng.lng });
        this.routeFilter.pickingCenter.set(false);
        return;
      }
      if (!this.planningMode()) {
        this.sidebar.close();
      }
      if (this.planningMode()) {
        this.routePlanner.selectPoint({ lat: e.latlng.lat, lon: e.latlng.lng });
      }
    });

    this.publicRouteLayer = L.featureGroup().addTo(this.map);

    // Redraw the start/end markers and the planned route whenever they change
    this.plannedRouteGroup = L.featureGroup().addTo(this.map);
        effect(
      () => this.renderPlannedRoute(this.routePlanner.points(), this.routePlanner.route()),
      { injector: this.injector },
    );

    effect(
      () => {
        if (this.sidebar.isOpen() || this.themeService.isAppearanceOpen()) {
          untracked(() => this.closeWaypointDetails());
        }
      },
      { injector: this.injector },
    );
    effect(
      () => {
        const update = this.sidebar.trackColorUpdate();
        if (update) {
          const lines = this.trackLines.get(update.track);
          if (lines) this.styleLines(lines, { color: update.color, weight: update.weight });
          untracked(() => this.applyFilters(this.routeFilter.filters()));

        }
      },
      { injector: this.injector },
    );

    // Style of the planned route, set from "Custom Route" in the sidebar
    effect(
      () => {
        const update = this.sidebar.plannedStyleUpdate();
        if (update) {
          this.routeLayer?.setStyle({ color: update.color, weight: update.weight });
        }
      },
      { injector: this.injector },
    );
    // The radar button looks active while the filters are shown in the sidebar
    effect(
      () => {
        const active = this.sidebar.isOpen() && this.sidebar.mode() === 'filters';
        this.filterButton?.classList.toggle('active', active);
      },
      { injector: this.injector },
    );

    // A public route was reported from the sidebar: remove its pin and its line
    effect(
      () => {
        const reportedId = this.sidebar.reportedRouteId();
        if (reportedId !== null) {
          untracked(() => this.removeReportedRoute(reportedId));
        }
      },
      { injector: this.injector },
    );

    // Whenever a filter changes: redraw the center of the radius and apply the filters to the tracks
    effect(
      () => {
        const filters = this.routeFilter.filters();
        this.renderFilterCenter(filters.center, filters.radiusKm);
        this.applyFilters(filters);
        this.applyWaypointFilters(filters);
        this.applyNearbyRouteFilters(filters);
      },
      { injector: this.injector },
      );

    // A public route was selected from the sidebar search list: draw it and zoom smoothly to it
    effect(
      () => {
        const request = this.sidebar.focusedPublicRoute();
        if (request) {
          untracked(() => this.drawPublicRoute(request.details, true));
        }
      },
      { injector: this.injector },
    );

    // Subscribe to loaded GPX
    this.gpxSubscription = this.gpxService.currentGpx$.subscribe((gpx) => {
      if (gpx) {
        this.renderGpx(gpx);
      }
    });
    this.publicWaypointLayer = L.featureGroup().addTo(this.map);
    this.nearbyRouteLayer = L.featureGroup().addTo(this.map);
    this.newWaypointLayer = L.featureGroup().addTo(this.map);
    void this.loadNearbyWaypoints();
    this.watchCameraIdle();

    // Update map markers and routes live when the user picks global map colors from Appearance
    effect(
      () => {
        this.themeService.waypointColor();
        untracked(() => this.refreshWaypointColors());
      },
      { injector: this.injector },
    );

    effect(
      () => {
        this.themeService.routeColor();
        untracked(() => this.refreshRouteColors());
      },
      { injector: this.injector },
    );

    // Update the tracks when the user changes color or thickness ("Custom Route" in the sidebar).
    // Only what changed is applied, so a new thickness keeps each GPX track's category color.
    this.styleSubscription = this.trackStyleHandler.style$.pipe(pairwise()).subscribe(([previous, style]) => {
      const changes: L.PathOptions = {};
      if (style.color !== previous.color) changes.color = style.color;
      if (style.weight !== previous.weight) changes.weight = style.weight;

      for (const [track, lines] of this.trackLines) {
        if (changes.color) track.color = changes.color; // keep the sidebar in sync with the map
        this.styleLines(lines, changes); // not the wide invisible click areas
      }
      this.routeLayer?.setStyle(changes);
    });

    // "Add Waypoint" in the menu: a marker follows the mouse until the user clicks
    effect(
      () => {
        if (this.placement.isPlacing()) {
          untracked(() => this.beginPlacing());
        } else {
          untracked(() => this.endPlacing());
        }
      },
      { injector: this.injector },
    );
  }

  private readonly onPlacingMouseMove = (e: L.LeafletMouseEvent): void => {
    if (!this.map) return;
    if (!this.ghostMarker) {
      this.ghostMarker = L.marker(e.latlng, {
        icon: this.waypointIcon({ lat: e.latlng.lat, lon: e.latlng.lng, isPublic: false }),
        interactive: false, // clicks go through to the map
        keyboard: false,
        opacity: 0.85,
      }).addTo(this.map);
    } else {
      this.ghostMarker.setLatLng(e.latlng);
    }
  };

  private beginPlacing(): void {
    if (!this.map) return;
    this.sidebar.close();
    this.closeWaypointDetails();
    this.closeEditModal();
    this.map.getContainer().classList.add('placing-waypoint');
    this.map.on('mousemove', this.onPlacingMouseMove);
  }

  private endPlacing(): void {
    if (!this.map) return;
    this.map.off('mousemove', this.onPlacingMouseMove);
    this.map.getContainer().classList.remove('placing-waypoint');
    this.ghostMarker?.remove();
    this.ghostMarker = undefined;
  }

  /** The user clicked: the waypoint is put on the map and its information form opens. */
  private placeWaypoint(latlng: L.LatLng): void {
    if (!this.newWaypointLayer) return;
    this.placement.stop();

    const wp: GpxWaypoint = { lat: latlng.lat, lon: latlng.lng, categories: [], photos: [], isPublic: false };
    const marker = L.marker(latlng, { icon: this.waypointIcon(wp) });
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      this.activeMarker = marker;
      this.activeWaypoint = wp;
      this.openWaypointDetails(wp);
    });
    marker.addTo(this.newWaypointLayer);
    this.waypointMarkers.set(wp, { marker, layer: this.newWaypointLayer });
    this.activeMarker = marker;
    this.activeWaypoint = wp;
    this.isNewWaypoint.set(true);
    this.openWaypointDetails(wp);
    this.openEditModal();
  }

  @HostListener('document:keydown.escape')
  public onEscape(): void {
    this.placement.stop();
    this.confirmDeleteOpen.set(false);
  }

  /** True while the "Are you sure?" pop-up for deleting a waypoint is shown */
  public readonly confirmDeleteOpen = signal(false);

  /** Canc on a selected private waypoint asks for confirmation (public ones cannot be deleted). */
  @HostListener('document:keydown.delete', ['$event'])
  public onDeleteKey(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return; // typing
    const wp = this.selectedWaypoint();
    if (!wp || wp.isPublic || this.isEditingWaypoint() || this.confirmDeleteOpen()) return;
    this.confirmDeleteOpen.set(true);
  }

  public cancelDelete(): void {
    this.confirmDeleteOpen.set(false);
  }

  /** Removes the selected private waypoint from the map (and from the loaded GPX data). */
  public confirmDelete(): void {
    const wp = this.selectedWaypoint();
    this.confirmDeleteOpen.set(false);
    if (!wp || wp.isPublic) return;

    this.activeMarker?.remove();
    const target = this.activeWaypoint ?? wp;
    this.waypointMarkers.delete(target);
    const waypoints = this.gpxService.getCurrentGpx()?.waypoints;
    const index = waypoints ? waypoints.indexOf(target) : -1;
    if (waypoints && index >= 0) waypoints.splice(index, 1);

    this.activeMarker = undefined;
    this.activeWaypoint = undefined;
    this.closeWaypointDetails();
    this.gpxService.showNotification({ type: 'success', message: 'Waypoint deleted.' });
  }

  /** Turns route planning on/off; the planned route stays on the map when turned off */
  public togglePlanningMode(): void {
    const enabled = !this.planningMode();
    this.planningMode.set(enabled);
    this.planButton?.classList.toggle('active', enabled);
    this.mapContainer.nativeElement.classList.toggle('planning-mode', enabled);
  }

  private renderPlannedRoute(stops: LatLon[], route: PlannedRoute | null): void {
    if (!this.map || !this.plannedRouteGroup) return;

    this.plannedRouteGroup.clearLayers();
    this.routeLayer = undefined;

    if (route) {
      const { color, weight } = this.sidebar.plannedDetails();
      const activeColor = untracked(() => this.themeService.resolveRouteColor(color));
      this.routeLayer = L.polyline(
        route.points.map((p): L.LatLngTuple => [p.lat, p.lon]),
        { color: activeColor, weight, opacity: 0.85, lineJoin: 'round' },
      ).addTo(this.plannedRouteGroup);
      // Outside planning/placement/filter-picking mode a click shows the route stats; otherwise it reaches the map
      this.routeLayer.on('click', (e: L.LeafletMouseEvent) => {
        if (this.planningMode() || this.placement.isPlacing() || this.routeFilter.pickingCenter()) return;
        L.DomEvent.stopPropagation(e);
        this.sidebar.showPlannedRoute(route);
      });
    }

    // A = start, B = destination, numbers = checkpoints in travel order
    for (let i = 0; i < stops.length; i++) {
      const isStart = i === 0;
      const isDestination = stops.length >= 2 && i === stops.length - 1;
      const icon = isStart ? START_ICON : isDestination ? END_ICON : createCheckpointIcon(i);
      L.marker([stops[i].lat, stops[i].lon], { icon, title: routePointName(i, stops.length) })
        .addTo(this.plannedRouteGroup);
    }
  }

    /** Applies a color and/or thickness to the lines of a track, keeping the elevation shades */
  private styleLines(lines: L.Polyline[], style: L.PathOptions): void {
    for (const line of lines) {
      const level = this.lineLevels.get(line);
      if (style.color !== undefined && level !== undefined) {
        line.setStyle({ ...style, color: shadeColor(style.color, level) });
      } else {
        line.setStyle(style);
      }
    }
  }
  /**
   * Renders parsed GPX tracks and waypoints on the Leaflet map.
   */
  public renderGpx(data: ParsedGpx): void {
    if (!this.map) return;

    if (!this.gpxLayerGroup) {
      this.gpxLayerGroup = L.featureGroup().addTo(this.map);
    } else {
      this.gpxLayerGroup.clearLayers();
    }
    this.forgetWaypoints(this.gpxLayerGroup);
    this.trackLines.clear();
    this.trackHitLines.clear();

    // 1. Draw tracks and routes
    for (const track of data.tracks) {
      if (!track.category) track.category = 'hiking';
      if (!track.color) track.color = ROUTE_CATEGORY_CONFIG[track.category].defaultColor;
      if (track.weight === undefined) track.weight = this.trackStyleHandler.getCurrentStyle().weight;
      if (track.distanceMeters === undefined) track.distanceMeters = calculateTrackDistanceMeters(track);
      if (track.estimatedDurationSeconds === undefined) {
        track.estimatedDurationSeconds = calculateEstimatedDuration(track.distanceMeters, track.category);
      }
      if (!track.difficulty) {
        const elevationStats = computeElevationStats(track.segments.flatMap((seg) => seg.elevations ?? []));
        track.difficulty = calculateRouteDifficulty(
          track.distanceMeters,
          track.category,
          elevationStats?.ascentMeters,
          track.estimatedDurationSeconds,
        );
      }

      const lines: L.Polyline[] = [];
      this.trackLines.set(track, lines);
      const hitLines: L.Polyline[] = [];
      this.trackHitLines.set(track, hitLines);
      const trackColor = this.themeService.resolveRouteColor(track.color);

      for (const seg of track.segments) {
        if (seg.points.length > 0) {
          const hitPolyline = L.polyline(seg.points, {
            weight: 22,
            opacity: 0,
            interactive: true,
          });
          const onTrackClick = (e: L.LeafletMouseEvent) => {
            if (this.planningMode() || this.placement.isPlacing() || this.routeFilter.pickingCenter()) return;
            L.DomEvent.stopPropagation(e);
            this.sidebar.showTrack(track, data.waypoints);
          };

          // With elevations the line is drawn in pieces, each a shade of the track color by slope;
          // without them, as one line
          const pieces: { points: [number, number][]; level?: number }[] =
            elevationGradientPieces(seg.points, seg.elevations) ?? [{ points: seg.points }];

          for (const piece of pieces) {
            const polyline = L.polyline(piece.points, {
              color: piece.level === undefined ? trackColor : shadeColor(trackColor, piece.level),
              weight: track.weight,
              opacity: 0.85,
              lineJoin: 'round',
            });
            if (piece.level !== undefined) this.lineLevels.set(polyline, piece.level);
            polyline.on('click', onTrackClick);
            polyline.addTo(this.gpxLayerGroup);
            lines.push(polyline);
          }

          hitPolyline.on('click', onTrackClick);
          hitPolyline.addTo(this.gpxLayerGroup);
          hitLines.push(hitPolyline);
        }
      }
    }
                                                
    // 2. Draw waypoints
    for (const wp of data.waypoints) {
      const marker = L.marker([wp.lat, wp.lon], { icon: this.waypointIcon(wp) });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        this.activeMarker = marker;
        this.activeWaypoint = wp;
        this.openWaypointDetails(wp);
      });
      marker.addTo(this.gpxLayerGroup);
      this.waypointMarkers.set(wp, { marker, layer: this.gpxLayerGroup });
    }

    // 3. Auto-zoom
    const bounds = this.gpxLayerGroup.getBounds();
    if (bounds.isValid()) {
      // Clear strict bounds so tracks outside Italy can be viewed
      this.map.setMaxBounds(undefined);
      const padding = 40;
      // Keep the track out from under the sidebar when it is open on the right
      const rightPadding = this.sidebar.isOpen() ? Math.min(SIDEBAR_MAP_OVERLAP_PX, this.map.getSize().x / 2) : padding;
      this.map.fitBounds(bounds, {
        paddingTopLeft: [padding, padding],
        paddingBottomRight: [rightPadding, padding],
        maxZoom: 16,
      });
    }

    // 4. The tracks just drawn follow the active filters
    this.applyFilters(this.routeFilter.filters());
  }

  /**
   * Shows, dashes or hides each track according to the active filters:
   * 1 or 2 filters not respected -> dashed line with a message, 3 or more -> hidden.
   */
  private applyFilters(filters: RouteFilters): void {
    if (!this.gpxLayerGroup) return;

    for (const [track, lines] of this.trackLines) {
      const result = evaluateTrack(track, filters);
      const hitLines = this.trackHitLines.get(track) ?? [];

      for (const layer of [...lines, ...hitLines]) {
        if (result.visibility === 'hidden') {
          this.gpxLayerGroup.removeLayer(layer);
        } else {
          this.gpxLayerGroup.addLayer(layer);
        }
      }

      lines.forEach((line) => line.setStyle({ dashArray: result.visibility === 'near' ? '8 8' : '' }));
      // The click area is on top of the line, so the message goes there
      for (const hit of hitLines) {
        if (result.visibility === 'near') {
          hit.bindTooltip(result.failed.join(', '), { sticky: true });
        } else {
          hit.unbindTooltip();
        }
      }
    }
  }

  /** Small marker on the center of the radius filter, with circle */
  private renderFilterCenter(center: LatLon | null, radiusKm: number): void {
    if (!this.map) return;

    this.centerMarker?.remove();
    this.radiusCircle?.remove();
    if(!center) {
      this.centerMarker = undefined;
      this.radiusCircle = undefined;
      return;
    }
    this.radiusCircle= 
    L.circle([center.lat, center.lon], {
      radius: radiusKm * 1000,
      color: '#2563eb',
      weight: 0.5,
      fillColor: '#2563eb',
      fillOpacity: 0.1,
      interactive: false,
    }).addTo(this.map);

    this.centerMarker = L.circleMarker([center.lat, center.lon], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#2563eb',
          fillOpacity: 1,
        }).addTo(this.map);
  }

  /**
   * Asks for the user's position (falling back to the center of Italy) and shows the public
   * waypoints within 200 km of it.
   */
  private async loadNearbyWaypoints(): Promise<void> {
    const { position, isFallback } = await this.location.getUserLocation();
    if (!this.publicWaypointLayer) return; // the map was destroyed in the meantime
    if (isFallback) {
      this.gpxService.showNotification({
        type: 'error',
        message: 'Your location is not available: showing the waypoints and routes near the center of Italy.',
      });
    }
    this.loadNearbyRoutes(position);
    this.nearbySubscription = this.waypointApi.loadNearby(position, NEARBY_RADIUS_KM).subscribe({
      next: (waypoints) => this.renderPublicWaypoints(waypoints),
      error: () =>
        this.gpxService.showNotification({ type: 'error', message: 'Could not load the nearby waypoints.' }),
    });
  }
  /** Forgets the markers of a layer that has just been cleared. */
  private forgetWaypoints(layer: L.FeatureGroup): void {
    for (const [wp, entry] of this.waypointMarkers) {
      if (entry.layer === layer) this.waypointMarkers.delete(wp);
    }
  }

  /** Draws the (orange) public waypoints coming from the backend. */
  public renderPublicWaypoints(waypoints: GpxWaypoint[]): void {
    if (!this.publicWaypointLayer) return;
    this.publicWaypointLayer.clearLayers();
    this.forgetWaypoints(this.publicWaypointLayer);
    this.loadedWaypointIds.clear();
    this.addPublicWaypoints(waypoints);
  }

  /** Adds the public waypoints not already on the map (the others stay untouched). Returns how many are new. */
  private addPublicWaypoints(waypoints: GpxWaypoint[]): number {
    const layer = this.publicWaypointLayer;
    if (!layer) return 0;
    let added = 0;
    for (const wp of waypoints) {
      if (wp.id !== undefined) {
        if (this.loadedWaypointIds.has(wp.id)) continue;
        this.loadedWaypointIds.add(wp.id);
      }
      const marker = L.marker([wp.lat, wp.lon], { icon: this.waypointIcon(wp) });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        this.activeMarker = marker;
        this.activeWaypoint = wp;
        this.openWaypointDetails(wp);
      });
      marker.addTo(layer);
      this.waypointMarkers.set(wp, { marker, layer });
      added++;
    }
    this.applyWaypointFilters(this.routeFilter.filters());
    return added;
  }

  /**
   * When the camera stops and stays still for 1 second, loads the public waypoints and routes
   * within 100 km of the center of the screen and adds them to the ones already shown.
   */
  private watchCameraIdle(): void {
    this.map?.on('movestart', () => clearTimeout(this.idleTimer));
    this.map?.on('moveend', () => {
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => this.loadAroundCameraCenter(), CAMERA_IDLE_MS);
    });
  }

  private loadAroundCameraCenter(): void {
    if (!this.map || !this.publicWaypointLayer || !this.nearbyRouteLayer) return;
    const center = this.map.getCenter();
    if (this.lastLoadedCenter && this.map.distance(center, this.lastLoadedCenter) < 1000) return;
    this.lastLoadedCenter = center;
    const position: LatLon = { lat: center.lat, lon: center.lng };

    let pending = 2;
    let found = 0;
    const done = (count: number): void => {
      found += count;
      if (--pending === 0 && found === 0) {
        this.gpxService.showNotification(
          { type: 'info', message: `No routes or waypoints within ${EXPLORE_RADIUS_KM} km of this point.` },
          NO_RESULTS_MESSAGE_MS,
        );
      }
    };
    const fail = (message: string) => () => {
      this.gpxService.showNotification({ type: 'error', message });
      done(0);
    };

    this.exploreWaypointsSubscription?.unsubscribe();
    this.exploreWaypointsSubscription = this.waypointApi.loadNearby(position, EXPLORE_RADIUS_KM).subscribe({
      next: (waypoints) => {
        this.addPublicWaypoints(waypoints);
        done(waypoints.length); // anything found counts, even if already on the map
      },
      error: fail('Could not load the nearby waypoints.'),
    });
    this.exploreRoutesSubscription?.unsubscribe();
    this.exploreRoutesSubscription = this.routePublishing.getNearbyRoutes(position, EXPLORE_RADIUS_KM).subscribe({
      next: (routes) => {
        this.addNearbyRoutes(routes);
        done(routes.length);
      },
      error: fail('Could not load the nearby routes.'),
    });
  }

  /** Adds the routes not already on the map to the ones shown. */
  private addNearbyRoutes(routes: NearbyRoute[]): void {
    const known = new Set(this.nearbyRoutes.map((r) => r.id));
    const fresh = routes.filter((r) => !known.has(r.id));
    if (fresh.length > 0) this.renderNearbyRoutes([...this.nearbyRoutes, ...fresh]);
  }
    /** Hides the waypoints that miss 3 or more filters, fades (with a message) those that miss 1 or 2. */
  private applyWaypointFilters(filters: RouteFilters): void {
    for (const [wp, {marker, layer}] of this.waypointMarkers) {
      const result = matchWaypoint(wp, filters);
      if (result.visibility === 'hidden') {
        layer.removeLayer(marker);
        continue;
      }
      layer.addLayer(marker);
      marker.setOpacity(result.visibility === 'near' ? 0.4 : 1);
      if (result.visibility === 'near') {
        marker.bindTooltip(result.failed.join(', '), { direction: 'top', offset: [0, -14] });
      } else {
        marker.unbindTooltip();
      }
    }
  }

  /** Loads the public routes within 100 km of the position. */
  private loadNearbyRoutes(position: LatLon): void {
    this.nearbyRoutesSubscription?.unsubscribe();
    this.nearbyRoutesSubscription = this.routePublishing
      .getNearbyRoutes(position, NEARBY_ROUTES_RADIUS_KM)
      .subscribe({
        next: (routes) => this.renderNearbyRoutes(routes),
        error: () =>
          this.gpxService.showNotification({ type: 'error', message: 'Could not load the nearby routes.' }),
      });
  }

    /** Draws one start pin for each nearby public route, colored by its category. */
    /** Draws one start pin for each nearby public route, colored by its category. */
  public renderNearbyRoutes(routes: NearbyRoute[]): void {
    if (!this.nearbyRouteLayer) return;
    this.nearbyRoutes = routes;
    this.nearbyRouteLayer.clearLayers();
    this.nearbyMarkers.clear();
    for (const route of routes) {
      const category = route.category.toLowerCase() as RouteCategory;
      const color = this.themeService.resolveRouteColor(ROUTE_CATEGORY_CONFIG[category]?.defaultColor ?? '#10b981');
      const marker = L.marker([route.startLatitude, route.startLongitude], {
        icon: createRouteStartIcon(color),
        riseOnHover: true,
      })
        .bindTooltip(route.name)
        .on('click', (e) => {
          if (this.planningMode() || this.placement.isPlacing() || this.routeFilter.pickingCenter()) return;
          L.DomEvent.stopPropagation(e);
          this.openNearbyRoute(route);
        });
      marker.addTo(this.nearbyRouteLayer);
      this.nearbyMarkers.set(route.id, marker);
    }
    this.applyNearbyRouteFilters(this.routeFilter.filters());
  }
  /** Same rules as the tracks: 1-2 filters missed -> faded pin with a message, 3 or more -> hidden. */
  private applyNearbyRouteFilters(filters: RouteFilters): void {
    if (!this.nearbyRouteLayer) return;
    // Elevation (altitude) is only in the route details
    const needsDetails =
      isAltitudeFilterActive(filters);

    for (const route of this.nearbyRoutes) {
      const marker = this.nearbyMarkers.get(route.id);
      if (!marker) continue; // e.g. reported and removed

      if (needsDetails) this.loadRoutePoints(route.id);
      const points: RoutePoint[] = this.routePoints.get(route.id) ?? [
        { latitude: route.startLatitude, longitude: route.startLongitude, elevation: null, name: null },
      ];
      const result = evaluatePublicRoute(route, points, filters);

      if (result.visibility === 'hidden') {
        this.nearbyRouteLayer.removeLayer(marker);
        continue;
      }
      this.nearbyRouteLayer.addLayer(marker);
      marker.setOpacity(result.visibility === 'near' ? 0.4 : 1);
      marker.bindTooltip(
        result.visibility === 'near' ? `${route.name}: ${result.failed.join(', ')}` : route.name,
      );
    }
  }

  /** Downloads the points of a public route once, then applies the filters again. */
  private loadRoutePoints(routeId: number): void {
    if (this.routePoints.has(routeId) || this.requestedRoutePoints.has(routeId)) return;
    this.requestedRoutePoints.add(routeId);
    this.routePublishing.getPublicRouteById(routeId).subscribe({
      next: (details) => {
        this.routePoints.set(routeId, details.points);
        this.applyNearbyRouteFilters(this.routeFilter.filters());
      },
      error: () => this.requestedRoutePoints.delete(routeId), // tried again at the next filter change
    });
  }

    /** Loads the full route of a clicked pin, draws it and shows its details in the sidebar. */
  private openNearbyRoute(route: NearbyRoute): void {
    this.publicRouteRequest?.unsubscribe();
    this.publicRouteRequest = this.routePublishing.getPublicRouteById(route.id).subscribe({
      next: (details) => {
        this.drawPublicRoute(details);
        this.sidebar.showPublicRoute(details);
      },
      error: () =>
        this.gpxService.showNotification({ type: 'error', message: 'Could not load this route. Try again later.' }),
    });
  }

  /** Draws the whole line of a public route (and start/end markers), replacing the previous one. */
  private drawPublicRoute(details: RouteDetails, animate = false): void {
    if (!this.map || !this.publicRouteLayer) return;
    this.publicRouteLayer.clearLayers();
    this.publicRouteLine = undefined;
    this.publicRouteStartMarker = undefined;
    this.publicRouteCategory = undefined;
    if (details.points.length === 0) return;

    const latLngs = details.points.map((p): L.LatLngTuple => [p.latitude, p.longitude]);
    const category = details.route.category.toLowerCase() as RouteCategory;
    this.publicRouteCategory = category;
    const color = this.themeService.resolveRouteColor(ROUTE_CATEGORY_CONFIG[category]?.defaultColor ?? '#10b981');

    const result = evaluatePublicRoute(details.route, details.points, this.routeFilter.filters());
    this.publicRouteLine = L.polyline(latLngs, {
      color,
      weight: 5,
      opacity: 0.9,
      lineJoin: 'round',
      dashArray: result.visibility === 'near' ? '8 8' : undefined,
    }).addTo(this.publicRouteLayer);    
    if (!this.nearbyMarkers.has(details.route.id)) {
      this.publicRouteStartMarker = L.marker(latLngs[0], { icon: createRouteStartIcon(color), title: details.route.name })
        .bindTooltip(details.route.name)
        .addTo(this.publicRouteLayer);
    }
    L.marker(latLngs[latLngs.length - 1], { icon: END_ICON, title: 'End' }).addTo(this.publicRouteLayer);

    const bounds = L.latLngBounds(latLngs);
    if (!this.italyBounds.contains(bounds)) {
      this.map.setMaxBounds(undefined);
    }

    // Keep the line out from under the sidebar, which opens on the right
    const padding = 40;
    const rightPadding = Math.min(SIDEBAR_MAP_OVERLAP_PX, this.map.getSize().x / 2);
    const fitOptions: L.FitBoundsOptions = {
      paddingTopLeft: [padding, padding],
      paddingBottomRight: [rightPadding, padding],
      maxZoom: 16,
    };

    if (animate) {
      this.map.flyToBounds(bounds, { ...fitOptions, duration: 1.0 });
    } else {
      this.map.fitBounds(bounds, fitOptions);
    }
  }

  /** Removes the pin and the line of a route that has just been reported. */
  private removeReportedRoute(routeId: number): void {
    const marker = this.nearbyMarkers.get(routeId);
    if (marker) {
      this.nearbyRouteLayer?.removeLayer(marker);
      this.nearbyMarkers.delete(routeId);
    }
    this.publicRouteLayer?.clearLayers();
    this.publicRouteLine = undefined;
    this.publicRouteStartMarker = undefined;
    this.publicRouteCategory = undefined;
  }

  private waypointIcon(wp: GpxWaypoint): L.DivIcon {
    return createWaypointIcon(wp, this.themeService.waypointColor());
  }

  /** Re-applies the active global waypoint color (or category defaults) to all map markers. */
  private refreshWaypointColors(): void {
    for (const [wp, { marker }] of this.waypointMarkers) {
      marker.setIcon(this.waypointIcon(wp));
    }
    if (this.ghostMarker) {
      this.ghostMarker.setIcon(this.waypointIcon({ lat: 0, lon: 0, isPublic: false }));
    }
  }

  /** Re-applies the active global route color (or category/track defaults) to all routes and start pins. */
  private refreshRouteColors(): void {
    this.sidebar.clearPlannedCustomColor();
    for (const [track, lines] of this.trackLines) {
      track.customColorOverride = false;
      const baseColor = track.color || ROUTE_CATEGORY_CONFIG[track.category ?? 'hiking'].defaultColor;
      const color = this.themeService.resolveRouteColor(baseColor);
      this.styleLines(lines, { color });
    }

    if (this.routeLayer) {
      const plannedColor = this.themeService.resolveRouteColor(this.sidebar.plannedDetails().color);
      this.routeLayer.setStyle({ color: plannedColor });
    }

    for (const route of this.nearbyRoutes) {
      const marker = this.nearbyMarkers.get(route.id);
      if (!marker) continue;
      const category = route.category.toLowerCase() as RouteCategory;
      const baseColor = ROUTE_CATEGORY_CONFIG[category]?.defaultColor ?? '#10b981';
      marker.setIcon(createRouteStartIcon(this.themeService.resolveRouteColor(baseColor)));
    }

    if (this.publicRouteCategory) {
      const baseColor = ROUTE_CATEGORY_CONFIG[this.publicRouteCategory]?.defaultColor ?? '#10b981';
      const color = this.themeService.resolveRouteColor(baseColor);
      this.publicRouteLine?.setStyle({ color });
      this.publicRouteStartMarker?.setIcon(createRouteStartIcon(color));
    }
  }

  //POP-UP Showing Info
  public selectedWaypoint = signal<GpxWaypoint | null>(null);
  public openWaypointDetails(wp: GpxWaypoint): void {
    this.sidebar.close();
    this.selectedWaypoint.set(wp);
  }
  /** Placeholder: reporting a public waypoint will be wired to the backend later. */
  public reportWaypoint(): void {}

  public closeWaypointDetails(): void {
    this.selectedWaypoint.set(null);
  }

  public previewPhotoUrl = signal<string | null>(null);
  public openPhotoPreview(url: string): void {
    this.previewPhotoUrl.set(url);
  }
  public closePhotoPreview(): void {
    this.previewPhotoUrl.set(null);
  }

  //POP-UP Adding Info
  public readonly availableCategories = AVAILABLE_CATEGORIES;
  public isEditingWaypoint = signal<boolean>(false);
  /** True while the form is filling in a waypoint that has just been placed (not saved yet) */
  public isNewWaypoint = signal<boolean>(false);
  public editCategories = signal<WaypointCategory[]>([]);
  public editName = signal<string>('');
  public editDesc = signal<string>('');
  public editPhotos = signal<string[]>([]);
  private activeMarker?: L.Marker;
  /** The waypoint object the active marker was drawn from (the selected one can be a copy of it) */
  private activeWaypoint?: GpxWaypoint;

  public openEditModal(): void {
    const wp = this.selectedWaypoint();
    if (!wp) return;
    this.editCategories.set(wp.categories ? [...wp.categories] : []);
    this.editName.set(wp.name || '');
    this.editDesc.set(wp.desc || '');
    this.editPhotos.set(wp.photos ? [...wp.photos] : []);
    this.isEditingWaypoint.set(true);
  }

  public closeEditModal(): void {
    this.isEditingWaypoint.set(false);
  }

  /** Cancel in the form: a waypoint that was just placed is removed from the map again. */
  public cancelEdit(): void {
    if (this.isNewWaypoint()) {
      if (this.activeMarker) this.newWaypointLayer?.removeLayer(this.activeMarker);
      if (this.activeWaypoint) this.waypointMarkers.delete(this.activeWaypoint);
      this.activeMarker = undefined;
      this.activeWaypoint = undefined;
      this.isNewWaypoint.set(false);
      this.closeWaypointDetails();
    }
    this.closeEditModal();
  }

  /** "Publish" in the form: saves the information and sends the waypoint to the backend. */
  public publishFromEdit(): void {
    if (!this.auth.isLoggedIn()) {
      this.gpxService.showNotification({ type: 'error', message: 'Log in to publish a waypoint.' });
      this.auth.requestLogin();
      return;
    }
    if (this.editCategories().length === 0) {
      this.gpxService.showNotification({ type: 'error', message: 'Choose at least one category to publish.' });
      return;
    }
    this.saveWaypointChanges();
    this.makeWaypointPublic();
  }

  public toggleCategory(cat: WaypointCategory): void {
    const current = this.editCategories();
    if (current.includes(cat)) {
      this.editCategories.set(current.filter((c) => c !== cat));
    } else {
      this.editCategories.set([...current, cat]);
    }
  }

  public onNameInput(event: Event): void {
    this.editName.set((event.target as HTMLInputElement).value);
  }

  public onDescInput(event: Event): void {
    this.editDesc.set((event.target as HTMLTextAreaElement).value);
  }

  //read image file and covert it in Base64
  public onPhotosSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const files = Array.from(input.files);
    const MAX_SIZE = 5 * 1024 * 1024; // max 5 MB for each photo

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        alert(`The file "${file.name}" is not a valid image.`);
        continue;
      }
      if (file.size > MAX_SIZE) {
        alert(`The image "${file.name}" exceeds the 5 MB limit.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          this.editPhotos.update((photos) => [...photos, reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    }
    input.value = '';
  }

  public removePhoto(index: number): void {
    this.editPhotos.update((photos) => photos.filter((_, i) => i !== index));
  }

  public saveWaypointChanges(): void {
    const wp = this.selectedWaypoint();
    if (!wp) return;

    wp.categories = this.editCategories();
    wp.name = this.editName().trim() || undefined;
    wp.desc = this.editDesc();
    wp.photos = this.editPhotos();

    this.selectedWaypoint.set({ ...wp });

    if (this.activeMarker) {
      this.activeMarker.setIcon(this.waypointIcon(wp));
    }

    this.isNewWaypoint.set(false);
    this.closeEditModal();
  }

  /** True while a waypoint is being sent to the backend */
  public readonly isPublishing = signal(false);

  /** "Make Public": saves the selected private waypoint on the backend; it then becomes orange. */
  public makeWaypointPublic(): void {
    const wp = this.selectedWaypoint();
    if (!wp || wp.isPublic || this.isPublishing()) return;

    if (!this.auth.isLoggedIn()) {
      this.gpxService.showNotification({ type: 'error', message: 'Log in to make a waypoint public.' });
      this.auth.requestLogin();
      return;
    }
    if (!wp.categories || wp.categories.length === 0) {
      this.gpxService.showNotification({
        type: 'error',
        message: 'Choose at least one category with "Custom Waypoint" before making it public.',
      });
      return;
    }

    this.isPublishing.set(true);
    this.publishSubscription = this.waypointApi.publish(wp).subscribe({
      next: (saved) => {
        this.isPublishing.set(false);
        for (const target of new Set([wp, this.activeWaypoint])) {
          if (!target) continue;
          target.id = saved.id;
          target.name = saved.name;
          target.isPublic = true;
          target.photos = saved.photos;
        }
        this.selectedWaypoint.set({ ...wp });
        this.activeMarker?.setIcon(this.waypointIcon(wp));
        this.gpxService.showNotification({ type: 'success', message: 'Waypoint published.' });
      },
      error: () => {
        this.isPublishing.set(false);
        // a 401 is already handled by the auth interceptor (it asks the user to log in again)
        this.gpxService.showNotification({ type: 'error', message: 'Could not publish the waypoint. Try again.' });
      },
    });
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /** Switch the style to the selected style */
  private applyStyle(styleId: string): void {
    const style = MAP_STYLES.find((s) => s.id === styleId);
    if (!style || !this.map) return;

    if (this.baseLayer) {
      this.map.removeLayer(this.baseLayer);
    }

    this.baseLayer = L.tileLayer(style.url, {
      attribution: style.attribution,
      maxZoom: style.maxZoom,
      maxNativeZoom: style.maxNativeZoom,
      subdomains: style.subdomains ?? 'abc',
    }).addTo(this.map);

    this.baseLayer.bringToBack();

    if (this.routeLayer) {
      this.routeLayer.bringToFront();
    }

    this.currentStyleId = styleId;
    this.styleItems.forEach((item) =>
      item.el.classList.toggle('active', item.id === styleId),
    );
  }

  /** Pen, Radar and Map Style icons */
  private addToolsControl(): void {
    const tools = new L.Control({ position: 'topleft' });

    tools.onAdd = () => {
      const container = L.DomUtil.create('div', 'map-tools');
      const bar = L.DomUtil.create('div', 'leaflet-bar', container);

      // Pen icon: plan a route by clicking a start and a destination
      this.planButton = this.createToolButton(bar, PEN_ICON, 'Plan a route', () => {
        this.togglePlanningMode();
      });
      // Radar icon: filter routes and waypoints
      this.filterButton = this.createToolButton(bar, RADAR_ICON, 'Filter routes and waypoints', () =>{
       if (this.sidebar.isOpen() && this.sidebar.mode() === 'filters') {
        this.sidebar.close();
       } else{
        this.sidebar.showFilters();
       }
      }) ;
      // Map Style icon
      this.createToolButton(bar, LAYERS_ICON, 'Map style', () => {
        this.toggleStylePanel();
      });

      // Map Style
      this.stylePanel = this.createStylePanel(container);

      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.disableScrollPropagation(container);
      return container;
    };

    tools.addTo(this.map!);
  }

  private createStylePanel(parent: HTMLElement): HTMLElement {
    const panel = L.DomUtil.create('div', 'style-panel', parent);
    panel.setAttribute('role', 'menu');

    const title = L.DomUtil.create('div', 'style-panel-title', panel);
    title.textContent = 'Map style';

    this.styleItems = MAP_STYLES.map((style) => {
      const item = L.DomUtil.create('button', 'style-item', panel) as HTMLButtonElement;
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');

      const label = L.DomUtil.create('span', 'style-label', item);
      label.textContent = style.label;

      const check = L.DomUtil.create('span', 'style-check', item);
      check.textContent = '✓';

      if (style.id === this.currentStyleId) {
        item.classList.add('active');
      }

      L.DomEvent.on(item, 'click', (e) => {
        L.DomEvent.stop(e);
        this.applyStyle(style.id);
        this.toggleStylePanel(false);
      });

      return { id: style.id, el: item };
    });

    return panel;
  }

  private toggleStylePanel(force?: boolean): void {
    if (!this.stylePanel) return;
    const open = force ?? !this.stylePanel.classList.contains('open');
    this.stylePanel.classList.toggle('open', open);
  }

  private createToolButton(
    container: HTMLElement,
    iconSvg: string,
    title: string,
    onClick: () => void,
  ): HTMLAnchorElement {
    const btn = L.DomUtil.create('a', 'map-tool-btn', container) as HTMLAnchorElement;
    btn.href = '#';
    btn.title = title;
    btn.setAttribute('role', 'button');
    btn.setAttribute('aria-label', title);
    btn.innerHTML = iconSvg;

    L.DomEvent.on(btn, 'click', (e) => {
      L.DomEvent.preventDefault(e);
      onClick();
    });
    return btn;
  }

  /** Called when the map becomes visible again after being hidden by another page */
  public refreshSize(): void {
    this.map?.invalidateSize();
  }

  ngOnDestroy(): void {
    this.gpxSubscription?.unsubscribe();
    this.styleSubscription?.unsubscribe();
    this.nearbySubscription?.unsubscribe();
    this.nearbyRoutesSubscription?.unsubscribe();
    this.exploreWaypointsSubscription?.unsubscribe();
    this.exploreRoutesSubscription?.unsubscribe();
    clearTimeout(this.idleTimer);
    this.nearbyRouteLayer = undefined;
    this.placement.stop();
    this.publishSubscription?.unsubscribe();
    this.publicWaypointLayer = undefined;
    this.publicRouteRequest?.unsubscribe();
    this.publicRouteLayer = undefined;
    this.map?.remove();
  }

}
