import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ElevationStats, computeElevationStats } from '../utils/route-stats';
import { calculateRouteDifficulty } from '../utils/route-difficulty';
import { ElevationService } from './elevation.service';
import { GpxService, GpxTrack, GpxWaypoint, RouteCategory, RouteDifficulty } from './gpx.service';
import { LatLon, PlannedRoute, RoutePlannerService } from './route-planner.service';
import { RouteDetails } from './route-publishing.service';

/**
 * Width of the map covered by the open sidebar, plus some margin. From sidebar.css: the panel is
 * --sidebar-width (340px) wide and starts 12px inside the map (--sidebar-inset 28px minus the 16px
 * padding of .content). Used to keep fitted tracks out from under the panel.
 */
export const SIDEBAR_MAP_OVERLAP_PX = 400;

/** Fewer elevations than this in a GPX file are not enough for stats: the terrain model is used instead. */
const MIN_FILE_ELEVATIONS = 2;

/** The route whose stats are shown in the sidebar */
export type SidebarRoute =
  | { kind: 'gpx'; track: GpxTrack; waypoints: GpxWaypoint[] }
  | { kind: 'planned'; route: PlannedRoute }
  | { kind: 'public'; details: RouteDetails };


/** Customization of a route created with the route planner (kept apart from the route itself) */
export interface PlannedRouteDetails {
  name: string;
  category: RouteCategory;
  difficulty: RouteDifficulty;
  color: string;
  customColorOverride?: boolean;
  weight: number;
}

export const DEFAULT_PLANNED_DETAILS: PlannedRouteDetails = {
  name: 'MyWay Route',
  category: 'hiking',
  difficulty: 'intermediate',
  color: '#10b981',
  weight: 5,
};


/** Where the elevation stats come from: the GPX file itself or the Open-Meteo terrain model */
export type ElevationSource = 'gpx' | 'open-meteo';
//the sidebar shows the stats of a route and filters
export type SidebarMode = 'route' | 'filters';

/** Screens of the sidebar: only one is shown at a time */
export type SidebarView = 'home' | 'search' | 'folders' | 'folder' | 'routeStats';

export interface SidebarScreen {
  view: SidebarView;
  /** Folder shown by the 'folder' screen */
  folderId?: number;
}

const HOME_SCREEN: SidebarScreen = { view: 'home' };

export type ElevationState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; stats: ElevationStats; source: ElevationSource }
  | { status: 'unavailable' };

type ElevationCacheKey = GpxTrack | PlannedRoute | RouteDetails;

@Injectable({
  providedIn: 'root',
})
export class SidebarService {
  private readonly elevationService = inject(ElevationService);
  private readonly routePlanner = inject(RoutePlannerService);
  private readonly gpxService = inject(GpxService);

  readonly isOpen = signal(false);
  /** Screens visited so far, the last one is shown: Back returns to the one before. Home is always first. */
  private readonly history = signal<SidebarScreen[]>([HOME_SCREEN]);
  readonly screen = computed(() => this.history()[this.history().length - 1]);
  /** Filters panel of the Search screen: hiding it keeps the filters as they are */
  readonly filtersPanelOpen = signal(false);
  /** 'filters' while the Search screen shows the filters panel (the map's radar button looks active) */
  readonly mode = computed<SidebarMode>(() =>
    this.screen().view === 'search' && this.filtersPanelOpen() ? 'filters' : 'route',
  );
  readonly selectedRoute = signal<SidebarRoute | null>(null);
  readonly elevation = signal<ElevationState>({ status: 'idle' });
  readonly trackColorUpdate = signal<{ track: GpxTrack; color: string; weight: number } | null>(null);
  readonly plannedDetails = signal<PlannedRouteDetails>({ ...DEFAULT_PLANNED_DETAILS });
  readonly plannedStyleUpdate = signal<{ color: string; weight: number } | null>(null);
  /** Id of the public route that has just been reported: the map removes its pin and line */
  readonly reportedRouteId = signal<number | null>(null);
  /** Public route chosen from the sidebar search list: the map draws it and zooms to it */
  readonly focusedPublicRoute = signal<{ details: RouteDetails } | null>(null);

  private elevationRequest?: Subscription;
  /** Elevation already looked up per track/route, so selecting it again does not call the API again */
  private readonly elevationCache = new WeakMap<ElevationCacheKey, ElevationStats>();
  /** Tracks which planned route was last initialized and whether the user manually set its difficulty */
  private lastPlannedRoute: PlannedRoute | null = null;
  private plannedDifficultyOverridden = false;

  constructor() {
    // Show the stats of a newly created route, and drop them once that route is cleared
    effect(() => {
      const route = this.routePlanner.route();
      untracked(() => {
        if (route) {
          this.showPlannedRoute(route);
        } else if (this.selectedRoute()?.kind === 'planned') {
          this.clearSelection();
        }
      });
    });

    // Loading another GPX file removes the previous tracks from the map
    this.gpxService.currentGpx$.pipe(takeUntilDestroyed()).subscribe((gpx) => {
      const selected = this.selectedRoute();
      if (selected?.kind === 'gpx' && !gpx?.tracks.includes(selected.track)) {
        this.clearSelection();
      }
    });

    // Without a selected route the Route stats screen has nothing to show: go back to the previous one
    effect(() => {
      if (this.screen().view === 'routeStats' && this.selectedRoute() === null) {
        untracked(() => this.back());
      }
    });
  }

  open(): void {
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }
  // Opens the sidebar on the filters
  showFilters(): void{
    this.navigate('search');
    this.filtersPanelOpen.set(true);
    this.open();
  }

  /** Shows a screen and remembers the current one for Back (nothing happens if it is already shown) */
  navigate(view: SidebarView, folderId?: number): void {
    const current = this.screen();
    if (current.view === view && current.folderId === folderId) return;
    this.history.update((screens) => [...screens, folderId === undefined ? { view } : { view, folderId }]);
  }

  /** Returns to the previous screen, or to Home when there is none */
  back(): void {
    this.history.update((screens) => (screens.length > 1 ? screens.slice(0, -1) : [HOME_SCREEN]));
  }

  /** Opens the sidebar on the stats of a GPX track; the file's waypoints provide the photos */
  showTrack(track: GpxTrack, waypoints: GpxWaypoint[] = []): void {
    this.select({ kind: 'gpx', track, waypoints });

    const fileStats = this.fileElevationStats(track);
    if (fileStats) {
      this.elevation.set({ status: 'ready', stats: fileStats, source: 'gpx' });
    } else {
      const path = track.segments.flatMap((seg) => seg.points.map(([lat, lon]) => ({ lat, lon })));
      this.loadElevation(track, path);
    }
  }

  /** Opens the sidebar on the stats of a route created with the route planner */
  showPlannedRoute(route: PlannedRoute): void {
    if (route !== this.lastPlannedRoute) {
      this.lastPlannedRoute = route;
      this.plannedDifficultyOverridden = false;
      const current = this.plannedDetails();
      this.plannedDetails.set({
        ...current,
        difficulty: calculateRouteDifficulty(
          route.distanceMeters,
          current.category,
          null,
          route.durationSeconds,
        ),
      });
    }
    this.select({ kind: 'planned', route });
    this.loadElevation(route, route.points);
  }

  /** Opens the sidebar on a public route loaded from the backend (points may carry elevations) */
  showPublicRoute(details: RouteDetails): void {
    this.select({ kind: 'public', details });

    const elevations = details.points.map((p) => p.elevation);
    const count = elevations.filter((ele) => ele !== null).length;
    const fileStats = count >= MIN_FILE_ELEVATIONS ? computeElevationStats(elevations) : null;
    if (fileStats) {
      this.elevation.set({ status: 'ready', stats: fileStats, source: 'gpx' });
    } else {
      this.loadElevation(details, details.points.map((p) => ({ lat: p.latitude, lon: p.longitude })));
    }
  }

  /** Shows a public route selected from the sidebar search list and asks the map to zoom to it */
  focusPublicRoute(details: RouteDetails): void {
    this.showPublicRoute(details);
    this.focusedPublicRoute.set({ details });
  }

  /** Drops the selection only if it is a public route (the planned route's details stay untouched) */
  clearPublicRoute(): void {
    if (this.selectedRoute()?.kind === 'public') {
      this.elevationRequest?.unsubscribe();
      this.selectedRoute.set(null);
      this.focusedPublicRoute.set(null);
      this.elevation.set({ status: 'idle' });
    }
  }

  /** Called after a public route was reported: drops it from the sidebar and tells the map to remove it */
  markRouteReported(routeId: number): void {
    this.reportedRouteId.set(routeId);
    this.clearPublicRoute();
    this.close();
  }

  updateGpxTrack(track: GpxTrack): void {
    this.trackColorUpdate.set({
      track,
      color: track.color || '#10b981',
      weight: track.weight ?? 5,
    });
    const current = this.selectedRoute();
    if (current?.kind === 'gpx' && current.track === track) {
      this.selectedRoute.set({ kind: 'gpx', track, waypoints: current.waypoints });
    }
  }

  updatePlannedDetails(details: PlannedRouteDetails): void {
    this.plannedDifficultyOverridden = true;
    this.plannedDetails.set({ ...details });
    this.plannedStyleUpdate.set({ color: details.color, weight: details.weight });
  }

  clearPlannedCustomColor(): void {
    const current = this.plannedDetails();
    if (current.customColorOverride) {
      this.plannedDetails.set({ ...current, customColorOverride: false });
    }
  }

  clearSelection(): void {
    this.elevationRequest?.unsubscribe();
    this.selectedRoute.set(null);
    this.focusedPublicRoute.set(null);
    this.elevation.set({ status: 'idle' });
    this.lastPlannedRoute = null;
    this.plannedDifficultyOverridden = false;
    this.plannedDetails.set({ ...DEFAULT_PLANNED_DETAILS });
    this.plannedStyleUpdate.set(null);
  }

  private select(route: SidebarRoute): void {
    this.elevationRequest?.unsubscribe();
    this.selectedRoute.set(route);
    this.navigate('routeStats');
    this.open();
  }

  /** Stats from the elevations stored in the GPX file, or null when it has too few of them */
  private fileElevationStats(track: GpxTrack): ElevationStats | null {
    const elevations = track.segments.flatMap((seg) => seg.elevations ?? []);
    const count = elevations.filter((ele) => ele !== null).length;
    return count >= MIN_FILE_ELEVATIONS ? computeElevationStats(elevations) : null;
  }

  private loadElevation(key: ElevationCacheKey, path: LatLon[]): void {
    const cached = this.elevationCache.get(key);
    if (cached) {
      this.elevation.set({ status: 'ready', stats: cached, source: 'open-meteo' });
      this.updatePlannedDifficultyWithAscent(key, cached.ascentMeters);
      return;
    }
    if (path.length === 0) {
      this.elevation.set({ status: 'unavailable' });
      return;
    }

    this.elevation.set({ status: 'loading' });
    this.elevationRequest = this.elevationService.getElevationProfile(path).subscribe({
      next: (profile) => {
        const stats = computeElevationStats(profile);
        if (!stats) {
          this.elevation.set({ status: 'unavailable' });
          return;
        }
        this.elevationCache.set(key, stats);
        this.elevation.set({ status: 'ready', stats, source: 'open-meteo' });
        this.updatePlannedDifficultyWithAscent(key, stats.ascentMeters);
      },
      error: () => this.elevation.set({ status: 'unavailable' }),
    });
  }

  private updatePlannedDifficultyWithAscent(key: ElevationCacheKey, ascentMeters: number): void {
    const selected = this.selectedRoute();
    if (selected?.kind === 'planned' && selected.route === key && !this.plannedDifficultyOverridden) {
      const current = this.plannedDetails();
      const computed = calculateRouteDifficulty(
        selected.route.distanceMeters,
        current.category,
        ascentMeters,
        selected.route.durationSeconds,
      );
      if (computed !== current.difficulty) {
        this.plannedDetails.set({ ...current, difficulty: computed });
      }
    }
  }

}