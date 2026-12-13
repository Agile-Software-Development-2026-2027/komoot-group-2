import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as L from 'leaflet';

import { ItalyMap } from './italy-map';
import { ROUTE_ENDPOINTS, WAYPOINT_ENDPOINTS } from '../config/api.config';
import { AuthService } from '../services/auth.service';
import { GpxService, type GpxWaypoint } from '../services/gpx.service';
import { ITALY_CENTER } from '../services/location.service';
import { RoutePlannerService } from '../services/route-planner.service';
import { SidebarService } from '../services/sidebar.service';
import { ThemeService } from '../services/theme.service';
import { TrackStyleHandler } from '../services/track-style-handler.service';
import { WaypointPlacementService } from '../services/waypoint-placement.service';

describe('ItalyMap', () => {
  let component: ItalyMap;
  let fixture: ComponentFixture<ItalyMap>;
  let routePlanner: RoutePlannerService;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ItalyMap],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(ItalyMap);
    component = fixture.componentInstance;
    routePlanner = TestBed.inject(RoutePlannerService);
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  function clickMap(lat: number, lng: number): void {
    (component as unknown as { map: L.Map }).map.fire('click', { latlng: L.latLng(lat, lng) });
  }

  /** Layers drawn by renderGpx, in drawing order (each track line is followed by its click area) */
  function gpxLayers(): L.Layer[] {
    return (component as unknown as { gpxLayerGroup: L.FeatureGroup }).gpxLayerGroup.getLayers();
  }

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should keep the top-right corner free for the sidebar and put the map controls top-left', () => {
    const topLeft = host.querySelector('.leaflet-top.leaflet-left')!;

    expect(host.querySelector('.leaflet-top.leaflet-right')?.children).toHaveLength(0);
    expect(topLeft.querySelector('.leaflet-control-zoom')).toBeTruthy();
    expect(topLeft.querySelector('a[title="Plan a route"]')).toBeTruthy();
    expect(topLeft.querySelector('a[title="Map style"]')).toBeTruthy();
  });

    it('should restyle only the track that was customized', async () => {
    const sidebar = TestBed.inject(SidebarService);
    const trackA = { category: 'cycling' as const, segments: [{ points: [[45, 7], [45.2, 7.2]] as [number, number][] }] };
    const trackB = { category: 'hiking' as const, segments: [{ points: [[46, 8], [46.2, 8.2]] as [number, number][] }] };
    component.renderGpx({
      fileName: 'rides.gpx',
      waypoints: [],
      tracks: [trackA, trackB],
      allCoordinates: [[45, 7], [45.2, 7.2], [46, 8], [46.2, 8.2]],
    });
    // layers: lineA, clickAreaA, lineB, clickAreaB
    const [lineA, clickAreaA, lineB] = gpxLayers() as L.Polyline[];
    expect(lineA.options).toMatchObject({ color: '#2563eb' }); // keeps the cycling color

    Object.assign(trackA, { color: '#ff00ff', weight: 9 });
    sidebar.updateGpxTrack(trackA);
    await fixture.whenStable();

    expect(lineA.options).toMatchObject({ weight: 9, color: '#ff00ff' });
    expect(clickAreaA.options.weight).toBe(22); // stays easy to click
    expect(lineB.options).toMatchObject({ weight: 5, color: '#10b981' }); // other track untouched
  });

  it('should show the stats of a clicked GPX track in the sidebar', () => {
    const sidebar = TestBed.inject(SidebarService);
    const showTrackSpy = vi.spyOn(sidebar, 'showTrack').mockImplementation(() => {});
    const waypoints = [{ lat: 45.1, lon: 7.1, name: 'Fountain', isPublic: false }];
    component.renderGpx({
      fileName: 'loop.gpx',
      waypoints,
      tracks: [{ name: 'Loop', segments: [{ points: [[45, 7], [45.2, 7.2]] }] }],
      allCoordinates: [[45, 7], [45.2, 7.2]],
    });

    const trackLine = gpxLayers().find((layer): layer is L.Polyline => layer instanceof L.Polyline)!;
    trackLine.fire('click', { latlng: L.latLng(45.1, 7.1) });

    expect(showTrackSpy).toHaveBeenCalledWith(expect.objectContaining({ name: 'Loop', distanceMeters: expect.any(Number) }), waypoints);
  });

  it('should compute GPX track difficulty taking its category into account', () => {
    const cyclingTrack = {
      name: '12 km ride',
      category: 'cycling' as const,
      distanceMeters: 12_000,
      segments: [{ points: [[45, 7], [45.1, 7.1]] as [number, number][] }],
    };
    const walkingTrack = {
      name: '12 km walk',
      category: 'walking' as const,
      distanceMeters: 12_000,
      segments: [{ points: [[45, 7], [45.1, 7.1]] as [number, number][] }],
    };

    component.renderGpx({
      fileName: 'compare.gpx',
      waypoints: [],
      tracks: [cyclingTrack, walkingTrack],
      allCoordinates: [[45, 7], [45.1, 7.1]],
    });

    expect((cyclingTrack as { difficulty?: string }).difficulty).toBe('easy');
    expect((walkingTrack as { difficulty?: string }).difficulty).toBe('hard');
  });

  it('should toggle route planning mode with the plan button', async () => {
    const planButton = host.querySelector<HTMLAnchorElement>('a[title="Plan a route"]')!;

    planButton.click();
    await fixture.whenStable();

    expect(component.planningMode()).toBe(true);
    expect(planButton.classList).toContain('active');
    expect(host.querySelector('.route-panel')?.textContent).toContain('set the starting point');

    planButton.click();
    await fixture.whenStable();

    expect(component.planningMode()).toBe(false);
    expect(host.querySelector('.route-panel')).toBeNull();
  });

  it('should send map clicks to the route planner only in planning mode', () => {
    const selectSpy = vi.spyOn(routePlanner, 'selectPoint');

    clickMap(41.9, 12.5);
    expect(selectSpy).not.toHaveBeenCalled();

    component.togglePlanningMode();
    clickMap(41.9, 12.5);
    expect(selectSpy).toHaveBeenCalledWith({ lat: 41.9, lon: 12.5 });
  });

  it('should mark the start and destination and show the route summary', async () => {
        routePlanner.points.set([
      { lat: 41.89, lon: 12.49 },
      { lat: 41.9, lon: 12.45 },
    ]);
    routePlanner.route.set({
      points: [
        { lat: 41.89, lon: 12.49 },
        { lat: 41.9, lon: 12.45 },
      ],
      distanceMeters: 4093.9,
      durationSeconds: 3276.4,
    });
    await fixture.whenStable();

    expect(host.querySelector('.route-marker-start')).toBeTruthy();
    expect(host.querySelector('.route-marker-end')).toBeTruthy();
    expect(host.querySelector('.route-panel')?.textContent).toContain('4.1 km · 55 min');
    expect(host.querySelector('.route-panel-btn.primary')?.textContent).toContain('Export GPX');
  });

  
  it('should mark each checkpoint with its number', async () => {
    routePlanner.points.set([
      { lat: 41.89, lon: 12.49 },
      { lat: 41.895, lon: 12.47 },
      { lat: 41.9, lon: 12.45 },
    ]);
    await fixture.whenStable();

    const checkpoints = host.querySelectorAll('.route-marker-checkpoint');
    expect(checkpoints).toHaveLength(1);
    expect(checkpoints[0].textContent).toBe('1');
    expect(host.querySelector('.route-marker-start')).toBeTruthy();
    expect(host.querySelector('.route-marker-end')).toBeTruthy();
  });

  
  it('should list the route points and swap or remove them from the panel', async () => {
    const swapSpy = vi.spyOn(routePlanner, 'swapPoints').mockImplementation(() => {});
    const removeSpy = vi.spyOn(routePlanner, 'removeCheckpoint').mockImplementation(() => {});
    component.togglePlanningMode();
    routePlanner.points.set([
      { lat: 41.89, lon: 12.49 },
      { lat: 41.895, lon: 12.47 },
      { lat: 41.9, lon: 12.45 },
    ]);
    await fixture.whenStable();

    const stops = host.querySelectorAll<HTMLLIElement>('.route-stop');
    expect(stops).toHaveLength(3);
    expect(stops[0].textContent).toContain('Start');
    expect(stops[1].textContent).toContain('Checkpoint 1');
    expect(stops[2].textContent).toContain('Destination');

    // The first point cannot go up, the last cannot go down, only checkpoints can be removed
    expect(stops[0].querySelector<HTMLButtonElement>('.route-stop-up')!.disabled).toBe(true);
    expect(stops[2].querySelector<HTMLButtonElement>('.route-stop-down')!.disabled).toBe(true);
    expect(stops[0].querySelector('.route-stop-remove')).toBeNull();
    expect(stops[2].querySelector('.route-stop-remove')).toBeNull();

    stops[1].querySelector<HTMLButtonElement>('.route-stop-down')!.click();
    expect(swapSpy).toHaveBeenCalledWith(1, 2);

    stops[1].querySelector<HTMLButtonElement>('.route-stop-remove')!.click();
    expect(removeSpy).toHaveBeenCalledWith(1);
  });

  it('should draw a searched public route and smoothly zoom to it when focused from the sidebar', async () => {
    const sidebar = TestBed.inject(SidebarService);
    const map = (component as unknown as { map: L.Map }).map;
    const flyToBoundsSpy = vi.spyOn(map, 'flyToBounds').mockImplementation(() => map);

    sidebar.focusPublicRoute({
      route: {
        id: 77,
        name: 'Amalfi Coast Path',
        category: 'HIKING',
        difficulty: 'MEDIUM',
        distanceMeters: 8500,
        estimatedTimeInMinutes: 140,
        publisherUsername: 'luca',
        pictureUrl: null,
        publicRoute: true,
        reported: false,
      },
      points: [
        { latitude: 40.633, longitude: 14.602, elevation: 120, name: null },
        { latitude: 40.641, longitude: 14.581, elevation: 310, name: null },
      ],
    });
    await fixture.whenStable();

    const publicRouteLayers = (
      component as unknown as { publicRouteLayer: L.FeatureGroup }
    ).publicRouteLayer.getLayers();
    expect(publicRouteLayers.some((layer) => layer instanceof L.Polyline)).toBe(true);
    expect(flyToBoundsSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ duration: 1.0, maxZoom: 16 }),
    );
  });

  describe('public waypoints', () => {
    let http: HttpTestingController;
    const privateWp = (): GpxWaypoint => ({ lat: 46, lon: 11, desc: 'View', categories: ['peak'], photos: [], isPublic: false });

    function publicLayers(): L.Marker[] {
      return (component as unknown as { publicWaypointLayer: L.FeatureGroup }).publicWaypointLayer.getLayers() as L.Marker[];
    }

    function selectPrivateWaypoint(wp: GpxWaypoint): void {
      component.renderGpx({ fileName: 'a.gpx', waypoints: [wp], tracks: [], allCoordinates: [[46, 11]] });
      const marker = gpxLayers().find((layer): layer is L.Marker => layer instanceof L.Marker)!;
      marker.fire('click', { latlng: marker.getLatLng() });
    }

    beforeEach(() => {
      http = TestBed.inject(HttpTestingController);
    });

    it('should load the public waypoints within 200 km of the user at startup (center of Italy as fallback)', async () => {
      await fixture.whenStable();
      const req = http.expectOne((r) => r.url === WAYPOINT_ENDPOINTS.nearby);
      expect(req.request.params.get('lat')).toBe(String(ITALY_CENTER.lat));
      expect(req.request.params.get('lon')).toBe(String(ITALY_CENTER.lon));
      expect(req.request.params.get('radiusKm')).toBe('200');

      req.flush([{ id: 1, categories: ['FOUNTAIN'], description: 'Cold water', latitude: 42, longitude: 12, photos: [], publisher: 'bob' }]);

      expect(publicLayers()).toHaveLength(1);
      expect(host.querySelector('.komoot-pin.is-public')).toBeTruthy();
    });

    it('should show Make Public only for private waypoints', async () => {
      selectPrivateWaypoint(privateWp());
      await fixture.whenStable();
      expect(host.querySelector('.btn-make-public')).toBeTruthy();
      expect(host.querySelector('.btn-customize-waypoint')).toBeTruthy();

      component.openWaypointDetails({ ...privateWp(), id: 3, isPublic: true });
      await fixture.whenStable();
      expect(host.querySelector('.btn-make-public')).toBeNull();
      expect(host.querySelector('.btn-customize-waypoint')).toBeNull();
      expect(host.querySelector('.btn-report-waypoint')).toBeTruthy();
    });

    it('should ask the user to log in instead of publishing when logged out', () => {
      const auth = TestBed.inject(AuthService);
      const loginSpy = vi.spyOn(auth, 'requestLogin');
      selectPrivateWaypoint(privateWp());

      component.makeWaypointPublic();

      expect(loginSpy).toHaveBeenCalled();
      http.expectNone(WAYPOINT_ENDPOINTS.waypoints);
    });

    it('should not publish a waypoint without categories', () => {
      vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(true);
      const notify = vi.spyOn(TestBed.inject(GpxService), 'showNotification');
      selectPrivateWaypoint({ ...privateWp(), categories: [] });

      component.makeWaypointPublic();

      http.expectNone(WAYPOINT_ENDPOINTS.waypoints);
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    });

    it('should save the waypoint and turn its marker orange when made public', async () => {
      vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(true);
      const wp = privateWp();
      selectPrivateWaypoint(wp);
      expect(host.querySelector('.komoot-pin.is-public')).toBeNull();

      component.makeWaypointPublic();
      http.expectOne(WAYPOINT_ENDPOINTS.waypoints).flush({
        id: 9, categories: ['PEAK'], description: 'View', latitude: 46, longitude: 11, photos: [], publisher: 'hiker',
      });
      await fixture.whenStable();

      expect(wp).toMatchObject({ id: 9, isPublic: true });
      expect(component.selectedWaypoint()).toMatchObject({ id: 9, isPublic: true });
      expect(host.querySelector('.komoot-pin.is-public')).toBeTruthy();
      expect(host.querySelector('.btn-make-public')).toBeNull();
    });

    it('should keep the waypoint private when the backend refuses it', () => {
      vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(true);
      const wp = privateWp();
      selectPrivateWaypoint(wp);

      component.makeWaypointPublic();
      http.expectOne(WAYPOINT_ENDPOINTS.waypoints).flush('bad', { status: 400, statusText: 'Bad Request' });

      expect(wp.isPublic).toBe(false);
      expect(component.isPublishing()).toBe(false);
    });
  });
  describe('loading the area where the camera stops', () => {
    let http: HttpTestingController;

    const wpJson = (id: number) => ({
      id, categories: ['FOUNTAIN'], description: 'Water', latitude: 40 + id / 100, longitude: 12, photos: [], publisher: 'bob',
    });
    const routeJson = (id: number) => ({
      id, name: `Route ${id}`, category: 'HIKING', difficulty: 'EASY', distanceMeters: 1000,
      estimatedTimeInMinutes: 30, publisherUsername: 'bob', pictureUrl: null,
      startLatitude: 40, startLongitude: 12, distanceFromUserKm: 1,
    });
    const publicLayers = () =>
      (component as unknown as { publicWaypointLayer: L.FeatureGroup }).publicWaypointLayer.getLayers();
    const routeLayers = () =>
      (component as unknown as { nearbyRouteLayer: L.FeatureGroup }).nearbyRouteLayer.getLayers();

    /** Moves the camera, then lets 1 second pass */
    function moveCameraAndWait(lat: number, lng: number): void {
      (component as unknown as { map: L.Map }).map.setView([lat, lng], 9, { animate: false });
      vi.advanceTimersByTime(1000);
    }

    beforeEach(async () => {
      http = TestBed.inject(HttpTestingController);
      await fixture.whenStable();
      // answer the startup requests
      http.match((r) => r.url === WAYPOINT_ENDPOINTS.nearby || r.url === ROUTE_ENDPOINTS.nearby)
        .forEach((r) => r.flush([]));
      vi.useFakeTimers();
    });

    afterEach(() => vi.useRealTimers());

    it('should load waypoints and routes within 100 km of the screen center after 1 second', () => {
      (component as unknown as { map: L.Map }).map.setView([41, 13], 9, { animate: false });
      vi.advanceTimersByTime(999);
      http.expectNone((r) => r.url === WAYPOINT_ENDPOINTS.nearby);

      vi.advanceTimersByTime(1);
      const wpReq = http.expectOne((r) => r.url === WAYPOINT_ENDPOINTS.nearby);
      const routeReq = http.expectOne((r) => r.url === ROUTE_ENDPOINTS.nearby);
      for (const req of [wpReq, routeReq]) {
        expect(req.request.params.get('lat')).toBe('41');
        expect(req.request.params.get('lon')).toBe('13');
        expect(req.request.params.get('radiusKm')).toBe('100');
      }
    });

    it('should wait again when the camera moves before the 1 second is over', () => {
      const map = (component as unknown as { map: L.Map }).map;
      map.setView([41, 13], 9, { animate: false });
      vi.advanceTimersByTime(700);
      map.setView([43, 11], 9, { animate: false });
      vi.advanceTimersByTime(700);
      http.expectNone((r) => r.url === WAYPOINT_ENDPOINTS.nearby);

      vi.advanceTimersByTime(300);
      expect(http.expectOne((r) => r.url === WAYPOINT_ENDPOINTS.nearby).request.params.get('lat')).toBe('43');
      http.expectOne((r) => r.url === ROUTE_ENDPOINTS.nearby);
    });

    it('should add the new items to the ones already on the map without duplicates', () => {
      moveCameraAndWait(41, 13);
      http.expectOne((r) => r.url === WAYPOINT_ENDPOINTS.nearby).flush([wpJson(1), wpJson(2)]);
      http.expectOne((r) => r.url === ROUTE_ENDPOINTS.nearby).flush([routeJson(1)]);
      expect(publicLayers()).toHaveLength(2);
      expect(routeLayers()).toHaveLength(1);

      moveCameraAndWait(43, 11);
      http.expectOne((r) => r.url === WAYPOINT_ENDPOINTS.nearby).flush([wpJson(2), wpJson(3)]);
      http.expectOne((r) => r.url === ROUTE_ENDPOINTS.nearby).flush([routeJson(1), routeJson(2)]);

      expect(publicLayers()).toHaveLength(3);
      expect(routeLayers()).toHaveLength(2);
    });

    it('should show a short info message when nothing is found', () => {
      const gpx = TestBed.inject(GpxService);
      const notify = vi.spyOn(gpx, 'showNotification');
      moveCameraAndWait(41, 13);
      http.expectOne((r) => r.url === WAYPOINT_ENDPOINTS.nearby).flush([]);
      http.expectOne((r) => r.url === ROUTE_ENDPOINTS.nearby).flush([]);

      expect(notify).toHaveBeenCalledWith(
        { type: 'info', message: 'No routes or waypoints within 100 km of this point.' },
        3000,
      );
    });

    it('should not show the message when something is found', () => {
      const notify = vi.spyOn(TestBed.inject(GpxService), 'showNotification');
      moveCameraAndWait(41, 13);
      http.expectOne((r) => r.url === WAYPOINT_ENDPOINTS.nearby).flush([]);
      http.expectOne((r) => r.url === ROUTE_ENDPOINTS.nearby).flush([routeJson(1)]);

      expect(notify).not.toHaveBeenCalled();
    });
  });

  describe('global map color customization', () => {
    let themeService: ThemeService;

    beforeEach(() => {
      localStorage.clear();
      themeService = TestBed.inject(ThemeService);
      themeService.reset();
    });

    afterEach(() => {
      themeService.reset();
      localStorage.clear();
    });

    it('recolors GPX tracks, nearby route start pins, and waypoints live and restores defaults on reset', async () => {
      await fixture.whenStable();

      component.renderGpx({
        fileName: 'trail.gpx',
        allCoordinates: [
          [45.0, 9.0],
          [45.1, 9.1],
        ],
        tracks: [
          {
            name: 'Trail',
            category: 'hiking',
            segments: [{ points: [[45.0, 9.0], [45.1, 9.1]] }],
          },
        ],
        waypoints: [{ lat: 45.0, lon: 9.0, name: 'Spring', categories: ['fountain'], isPublic: false }],
      });
      component.renderPublicWaypoints([
        { id: 99, lat: 45.05, lon: 9.05, name: 'Public Peak', categories: ['peak'], isPublic: true },
      ]);
      component.renderNearbyRoutes([
        {
          id: 7,
          name: 'Lake loop',
          category: 'CYCLING',
          difficulty: 'EASY',
          distanceMeters: 5000,
          estimatedTimeInMinutes: 20,
          publisherUsername: 'alice',
          pictureUrl: null,
          startLatitude: 45.2,
          startLongitude: 9.2,
          distanceFromUserKm: 2,
        },
      ]);

      themeService.setRouteColor('crimson');
      themeService.setWaypointColor('violet');
      fixture.detectChanges();

      const trackLines = (component as unknown as { trackLines: Map<unknown, L.Polyline[]> }).trackLines;
      const renderedLine = Array.from(trackLines.values())[0][0];
      expect(renderedLine.options.color).toBe('#dc2626');

      const nearbyMarkers = (component as unknown as { nearbyMarkers: Map<number, L.Marker> }).nearbyMarkers;
      const startIconHtml = (nearbyMarkers.get(7)!.getIcon() as L.DivIcon).options.html as string;
      expect(startIconHtml).toContain('fill="#dc2626"');

      const wpMarkers = (
        component as unknown as { waypointMarkers: Map<GpxWaypoint, { marker: L.Marker }> }
      ).waypointMarkers;
      const privateMarker = Array.from(wpMarkers.entries()).find(([wp]) => !wp.isPublic)![1].marker;
      const publicMarker = Array.from(wpMarkers.entries()).find(([wp]) => wp.isPublic)![1].marker;

      const privateWpHtml = (privateMarker.getIcon() as L.DivIcon).options.html as string;
      const publicWpHtml = (publicMarker.getIcon() as L.DivIcon).options.html as string;
      expect(privateWpHtml).toContain('linear-gradient(135deg, #7c3aed, #5b21b6)');
      expect(privateWpHtml).not.toContain('is-outlined');
      expect(publicWpHtml).toContain('is-outlined');
      expect(publicWpHtml).toContain('background: #ffffff; border: 2.5px solid #7c3aed; color: #7c3aed;');

      themeService.reset();
      fixture.detectChanges();

      expect(renderedLine.options.color).toBe('#10b981');
      const restoredStartHtml = (nearbyMarkers.get(7)!.getIcon() as L.DivIcon).options.html as string;
      expect(restoredStartHtml).toContain('fill="#2563eb"');
      const restoredPrivateHtml = (privateMarker.getIcon() as L.DivIcon).options.html as string;
      const restoredPublicHtml = (publicMarker.getIcon() as L.DivIcon).options.html as string;
      expect(restoredPrivateHtml).toContain('#38bdf8');
      expect(restoredPublicHtml).toContain('#fb923c');
      expect(restoredPublicHtml).not.toContain('is-outlined');
    });

    it('closes the waypoint details panel when the appearance popover opens', async () => {
      await fixture.whenStable();
      component.openWaypointDetails({ lat: 45.0, lon: 9.0, name: 'Spring', isPublic: false });
      expect(component.selectedWaypoint()).not.toBeNull();

      themeService.isAppearanceOpen.set(true);
      fixture.detectChanges();

      expect(component.selectedWaypoint()).toBeNull();
    });

    it('lets clicks on a GPX route place a waypoint instead of opening the sidebar when placing mode is active', async () => {
      await fixture.whenStable();
      const sidebar = TestBed.inject(SidebarService);
      const placement = TestBed.inject(WaypointPlacementService);

      component.renderGpx({
        fileName: 'trail.gpx',
        allCoordinates: [
          [45.0, 9.0],
          [45.1, 9.1],
        ],
        tracks: [
          {
            name: 'Trail',
            category: 'hiking',
            segments: [{ points: [[45.0, 9.0], [45.1, 9.1]] }],
          },
        ],
        waypoints: [],
      });

      placement.start();
      fixture.detectChanges();

      const trackLines = (component as unknown as { trackLines: Map<unknown, L.Polyline[]> }).trackLines;
      const renderedLine = Array.from(trackLines.values())[0][0];
      renderedLine.fire('click', { latlng: L.latLng(45.05, 9.05) });
      fixture.detectChanges();

      expect(sidebar.isOpen()).toBe(false);
    });
  });
});
