import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Sidebar } from './sidebar';
import { FOLDER_ENDPOINTS, ROUTE_ENDPOINTS } from '../config/api.config';
import { OPEN_METEO_GEOCODING_URL } from '../services/geocoding.service';
import { SidebarService } from '../services/sidebar.service';
import { RouteFilterService } from '../services/route-filter.service';
import { ThemeService } from '../services/theme.service';
import { RoutePlannerService } from '../services/route-planner.service';
import { OPEN_METEO_ELEVATION_URL } from '../services/elevation.service';
import { GpxTrack } from '../services/gpx.service';

const GPX_TRACK: GpxTrack = {
  name: 'Monte Rosa loop',
  category: 'hiking',
  difficulty: 'intermediate',
  color: '#10b981',
  distanceMeters: 12345,
  estimatedDurationSeconds: 11100,
  segments: [{ points: [[45.9, 7.8], [45.91, 7.81], [45.92, 7.82]], elevations: [1800, 2250, 2100] }],
};

describe('Sidebar', () => {
  let fixture: ComponentFixture<Sidebar>;
  let sidebar: SidebarService;
  let http: HttpTestingController;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(Sidebar);
    sidebar = TestBed.inject(SidebarService);
    http = TestBed.inject(HttpTestingController);
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  const panel = () => host.querySelector<HTMLElement>('.sidebar-panel')!;
  const toggle = () => host.querySelector<HTMLButtonElement>('.sidebar-toggle')!;
  const statValues = () =>
    Array.from(host.querySelectorAll('.stat')).map((el) => [
      el.querySelector('.stat-label')?.textContent?.trim(),
      el.querySelector('.stat-value')?.textContent?.trim(),
    ]);

  it('should only show the toggle icon while closed', () => {
    expect(toggle().classList).not.toContain('hidden');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(panel().classList).not.toContain('open');
    expect(panel().hasAttribute('inert')).toBe(true);
  });

  it('should open when the icon is clicked and close with the close button', async () => {
    toggle().click();
    await fixture.whenStable();

    expect(sidebar.isOpen()).toBe(true);
    expect(panel().classList).toContain('open');
    expect(panel().hasAttribute('inert')).toBe(false);
    expect(toggle().classList).toContain('hidden');

    host.querySelector<HTMLButtonElement>('.panel-close')!.click();
    await fixture.whenStable();

    expect(sidebar.isOpen()).toBe(false);
    expect(panel().classList).not.toContain('open');
  });

  it('should start on Home with only the search bar and the saved folders', () => {
    expect(sidebar.screen().view).toBe('home');
    expect(host.querySelector('.panel-brand')?.textContent).toContain('MyWay');
    expect(host.querySelector('.panel-back')).toBeNull();
    expect(host.querySelector('.home-search')).toBeTruthy();
    expect(host.querySelector('.section-heading')?.textContent).toContain('Your saved folders');
    expect(host.querySelector('.stats-grid')).toBeNull();
    expect(host.querySelector('.empty-state')).toBeNull();
    expect(host.querySelector('.filters-card')).toBeNull();
  });

  it('should show the stats and photos of a clicked GPX route', async () => {
    sidebar.showTrack(GPX_TRACK, [
      { lat: 45.9, lon: 7.8, photos: ['photo-a.jpg', 'photo-b.jpg'], isPublic: false },
      { lat: 45.92, lon: 7.82, photos: ['photo-a.jpg'], isPublic: false },
    ]);
    await fixture.whenStable();

    expect(panel().classList).toContain('open');
    expect(host.querySelector('.route-name')?.textContent).toContain('Monte Rosa loop');
    expect(host.querySelector('.difficulty-badge')?.textContent).toContain('intermediate');
    expect(statValues()).toEqual([
      ['Distance', '12.3 km'],
      ['Estimated time', '3 h 5 min'],
      ['Max altitude', '2,250 m'],
      ['Min altitude', '1,800 m'],
      ['Ascent', '450 m'],
      ['Descent', '150 m'],
    ]);
    expect(host.querySelector('.stats-note')).toBeNull(); // elevation comes from the file

    const photos = host.querySelectorAll<HTMLButtonElement>('.photo-btn');
    expect(photos).toHaveLength(2);
    photos[1].click();
    await fixture.whenStable();
    expect(host.querySelector<HTMLImageElement>('.photo-lightbox-img')?.getAttribute('src')).toBe('photo-b.jpg');
  });

  it('should show the stats of a created route once its elevation is loaded', async () => {
    TestBed.inject(RoutePlannerService).route.set({
      points: [
        { lat: 41.89, lon: 12.49 },
        { lat: 41.9, lon: 12.45 },
      ],
      distanceMeters: 4093.9,
      durationSeconds: 3276.4,
    });
    await fixture.whenStable();

    expect(host.querySelector('.route-caption')?.textContent).toContain('Created route');
    expect(host.querySelectorAll('.skeleton')).toHaveLength(4);

    http.expectOne((req) => req.url === OPEN_METEO_ELEVATION_URL).flush({ elevation: [21, 48] });
    await fixture.whenStable();

    expect(statValues()).toEqual([
      ['Distance', '4.1 km'],
      ['Estimated time', '55 min'],
      ['Max altitude', '48 m'],
      ['Min altitude', '21 m'],
      ['Ascent', '27 m'],
      ['Descent', '0 m'],
    ]);
    expect(host.querySelector('.stats-note')?.textContent).toContain('Open-Meteo');
    expect(host.querySelector('.photos-grid')).toBeNull();
  });

  it('should customize the color and thickness of the routes with "Custom Route" modal', async () => {
    const track: GpxTrack = { ...GPX_TRACK };
    sidebar.showTrack(track, []);
    await fixture.whenStable();

    const swatch = host.querySelector<HTMLElement>('.track-line-swatch')!;
    expect(host.querySelector('.track-style-label')?.textContent).toContain('Color category hiking');
    expect(swatch.style.backgroundColor).toBe('rgb(16, 185, 129)'); // #10b981
    expect(host.querySelector('.edit-modal-card')).toBeNull();

    host.querySelector<HTMLButtonElement>('.btn-primary')!.click();
    await fixture.whenStable();

    expect(host.querySelector('.edit-modal-card')).toBeTruthy();
    const colorInput = host.querySelector<HTMLInputElement>('.edit-modal-card input[type=color]')!;
    const weightInput = host.querySelector<HTMLInputElement>('.edit-modal-card input[type=range]')!;
    expect(colorInput.value).toBe('#10b981'); // the route's current color, not the default red

    weightInput.value = '8';
    weightInput.dispatchEvent(new Event('input'));
    colorInput.value = '#123456';
    colorInput.dispatchEvent(new Event('input'));

    host.querySelector<HTMLButtonElement>('.btn-modal-save')!.click();
    await fixture.whenStable();

    expect(host.querySelector('.edit-modal-card')).toBeNull();
    expect(track.color).toBe('#123456');
    expect(track.weight).toBe(8);
    expect(swatch.style.height).toBe('8px');
    expect(swatch.style.backgroundColor).toBe('rgb(18, 52, 86)');
  });

  it('should display difficulty related to category and recalculate difficulty when category changes', async () => {
    const track: GpxTrack = {
      name: 'Flat 12 km loop',
      category: 'hiking',
      difficulty: 'intermediate',
      color: '#10b981',
      distanceMeters: 12_000,
      estimatedDurationSeconds: 10_800,
      segments: [{ points: [[45.9, 7.8], [45.95, 7.85]], elevations: [100, 120] }],
    };
    sidebar.showTrack(track, []);
    await fixture.whenStable();

    expect(host.querySelector('.difficulty-context')?.textContent).toContain('Intermediate for Hiking');

    // Open Customize Route modal
    host.querySelector<HTMLButtonElement>('.btn-primary')!.click();
    await fixture.whenStable();

    const chips = Array.from(host.querySelectorAll<HTMLButtonElement>('.edit-modal-card .category-select-chip'));
    const findChip = (label: string) => chips.find((c) => c.textContent?.trim() === label)!;

    // Switching to cycling makes 12 km flat "easy"
    findChip('cycling').click();
    await fixture.whenStable();
    expect(findChip('easy').classList).toContain('selected');
    expect(host.querySelector('.difficulty-guide')?.textContent).toContain('Cycling scale');

    // Switching to walking makes 12 km flat "hard"
    findChip('walking').click();
    await fixture.whenStable();
    expect(findChip('hard').classList).toContain('selected');

    host.querySelector<HTMLButtonElement>('.btn-modal-save')!.click();
    await fixture.whenStable();

    expect(track.category).toBe('walking');
    expect(track.difficulty).toBe('hard');
    expect(host.querySelector('.difficulty-context')?.textContent).toContain('Hard for Walking');
  });

  describe('route search', () => {
    afterEach(() => vi.useRealTimers());

    it('should show a search bar in the sidebar and display matching routes in a list while typing', () => {
      vi.useFakeTimers();
      sidebar.open();
      fixture.detectChanges();

      const input = host.querySelector<HTMLInputElement>('.search-input')!;
      expect(input).toBeTruthy();

      input.value = 'Vesuvio';
      input.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(300);

      const searchReq = http.expectOne((req) => req.url === ROUTE_ENDPOINTS.search);
      expect(searchReq.request.params.get('q')).toBe('Vesuvio');
      const geoReq = http.expectOne((req) => req.url === OPEN_METEO_GEOCODING_URL);

      searchReq.flush([
        {
          id: 11,
          name: 'Monte Vesuvio Trail',
          category: 'HIKING',
          difficulty: 'MEDIUM',
          distanceMeters: 6400,
          estimatedTimeInMinutes: 110,
          publisherUsername: 'mario',
          pictureUrl: null,
          publicRoute: true,
          reported: false,
        },
      ]);
      geoReq.flush({ results: [] });
      fixture.detectChanges();

      const items = host.querySelectorAll('.search-route-item');
      expect(items).toHaveLength(1);
      expect(items[0].textContent).toContain('Monte Vesuvio Trail');
      expect(items[0].textContent).toContain('mario');
      // Only shown in the list so far, not focused on the map yet
      expect(sidebar.focusedPublicRoute()).toBeNull();
    });

    it('should list all routes in a selected place and focus a route on the map when clicked', () => {
      vi.useFakeTimers();
      sidebar.open();
      fixture.detectChanges();

      const input = host.querySelector<HTMLInputElement>('.search-input')!;
      input.value = 'Napoli';
      input.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(300);

      http.expectOne((req) => req.url === ROUTE_ENDPOINTS.search).flush([]);
      http.expectOne((req) => req.url === OPEN_METEO_GEOCODING_URL).flush({
        results: [
          {
            id: 101,
            name: 'Naples',
            latitude: 40.85,
            longitude: 14.27,
            country_code: 'IT',
            admin1: 'Campania',
            country: 'Italy',
          },
        ],
      });
      fixture.detectChanges();

      const placeBtn = host.querySelector<HTMLButtonElement>('.search-place-item')!;
      expect(placeBtn.textContent).toContain('Naples');
      placeBtn.click();

      const nearbyReq = http.expectOne((req) => req.url === ROUTE_ENDPOINTS.nearby);
      expect(nearbyReq.request.params.get('lat')).toBe('40.85');
      expect(nearbyReq.request.params.get('lon')).toBe('14.27');
      expect(nearbyReq.request.params.get('radiusKm')).toBe('25');

      nearbyReq.flush([
        {
          id: 42,
          name: 'Posillipo Loop',
          category: 'WALKING',
          difficulty: 'EASY',
          distanceMeters: 4200,
          estimatedTimeInMinutes: 60,
          publisherUsername: 'elena',
          pictureUrl: null,
          startLatitude: 40.81,
          startLongitude: 14.21,
          distanceFromUserKm: 4.5,
        },
      ]);
      fixture.detectChanges();

      const routeBtn = host.querySelector<HTMLButtonElement>('.search-route-item')!;
      expect(routeBtn.textContent).toContain('Posillipo Loop');
      expect(routeBtn.textContent).toContain('4.5 km away');
      expect(sidebar.focusedPublicRoute()).toBeNull();

      routeBtn.click();
      http.expectOne(ROUTE_ENDPOINTS.publicDetails(42)).flush({
        route: {
          id: 42,
          name: 'Posillipo Loop',
          category: 'WALKING',
          difficulty: 'EASY',
          distanceMeters: 4200,
          estimatedTimeInMinutes: 60,
          publisherUsername: 'elena',
          pictureUrl: null,
          publicRoute: true,
          reported: false,
        },
        points: [
          { latitude: 40.81, longitude: 14.21, elevation: 50, name: null },
          { latitude: 40.82, longitude: 14.22, elevation: 95, name: null },
        ],
      });
      fixture.detectChanges();

      expect(sidebar.focusedPublicRoute()?.details.route.id).toBe(42);
      expect(host.querySelector('.route-name')?.textContent).toContain('Posillipo Loop');
    });
  });

  it('updates "Look on the map" preview when customizing a single route while a global map color is active', () => {
    const themeService = TestBed.inject(ThemeService);
    themeService.setRouteColor('crimson');

    const track: GpxTrack = { ...GPX_TRACK, segments: [...GPX_TRACK.segments] };
    sidebar.showTrack(track);
    fixture.detectChanges();

    const swatch = () => host.querySelector<HTMLElement>('.track-line-swatch')!;
    expect(swatch().style.backgroundColor).toBe('rgb(220, 38, 38)'); // Crimson

    const customBtn = Array.from(host.querySelectorAll<HTMLButtonElement>('.btn-primary')).find((b) =>
      b.textContent?.includes('Custom Route'),
    )!;
    customBtn.click();
    fixture.detectChanges();

    const colorInput = host.querySelector<HTMLInputElement>('input[type="color"]')!;
    colorInput.value = '#16a34a';
    colorInput.dispatchEvent(new Event('input'));
    host.querySelector<HTMLButtonElement>('.btn-modal-save')!.click();
    fixture.detectChanges();

    expect(swatch().style.backgroundColor).toBe('rgb(22, 163, 74)');
    expect(host.querySelector('.track-style-label')?.textContent).toContain('Custom color');

    themeService.reset();
  });
});

function base64Url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Unsigned JWT-shaped token: enough for the frontend to consider the user logged in */
function fakeJwt(): string {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${base64Url({ alg: 'HS256' })}.${base64Url({ sub: 'mario@example.com', iat: 1, exp })}.signature`;
}

const FOLDERS = [
  { id: 1, name: 'Dolomites' },
  { id: 2, name: 'Weekend rides' },
  { id: 3, name: 'Lakes' },
  { id: 4, name: 'Coast' },
  { id: 5, name: 'Winter' },
];

describe('Sidebar navigation', () => {
  let fixture: ComponentFixture<Sidebar>;
  let sidebar: SidebarService;
  let http: HttpTestingController;
  let host: HTMLElement;

  beforeEach(async () => {
    localStorage.setItem('myway.jwt', fakeJwt()); // the folders of a logged-in user are loaded
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(Sidebar);
    sidebar = TestBed.inject(SidebarService);
    http = TestBed.inject(HttpTestingController);
    host = fixture.nativeElement as HTMLElement;
    sidebar.open();
    await fixture.whenStable();
    http.expectOne(FOLDER_ENDPOINTS.folders).flush(FOLDERS);
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  const title = () => host.querySelector('.panel-title')?.textContent?.trim();
  /** Clicks like a user does: the button gets the focus, then the click */
  const click = async (button: HTMLButtonElement) => {
    button.focus();
    button.click();
    await fixture.whenStable();
  };
  const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
  const pressEscape = async (target: Element) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
  };

  it('should open Search from the Home search bar, focus its box and go back with Back or Esc', async () => {
    await click(button('.home-search'));
    expect(sidebar.screen().view).toBe('search');
    expect(title()).toBe('Search');
    expect(button('.panel-back').getAttribute('aria-label')).toBe('Back');
    expect(document.activeElement).toBe(host.querySelector('.search-input'));

    await pressEscape(host.querySelector('.search-input')!);
    expect(sidebar.screen().view).toBe('home');
    expect(document.activeElement).toBe(host.querySelector('.panel-brand'));

    await click(button('.home-search'));
    await click(button('.panel-back'));
    expect(sidebar.screen().view).toBe('home');
  });

  it('should hide the filters by default and keep them when their panel is hidden again', async () => {
    await click(button('.home-search'));
    const toggle = () => button('.filters-toggle');
    expect(host.querySelector('.filters-card')).toBeNull();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-label')).toBe('Show filters');
    expect(host.querySelector('.filters-badge')).toBeNull();

    await click(toggle());
    expect(host.querySelector('.filters-card')).toBeTruthy();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(sidebar.mode()).toBe('filters'); // the radar button on the map looks active

    const cycling = Array.from(
      host.querySelectorAll<HTMLButtonElement>('.filters-card .category-select-chip'),
    ).find((chip) => chip.textContent?.trim() === 'cycling')!;
    await click(cycling);
    expect(host.querySelector('.filters-badge')?.textContent?.trim()).toBe('1');

    await click(toggle());
    expect(host.querySelector('.filters-card')).toBeNull();
    expect(TestBed.inject(RouteFilterService).filters().category).toBe('cycling');
    expect(toggle().classList).toContain('has-filters');
    expect(host.querySelector('.filters-badge')?.textContent?.trim()).toBe('1');
    expect(toggle().getAttribute('aria-label')).toBe('Show filters (1 active)');
  });

  it('should open the filters from the map radar button on the Search screen', async () => {
    sidebar.showFilters();
    await fixture.whenStable();
    expect(title()).toBe('Search');
    expect(host.querySelector('.filters-card')).toBeTruthy();
  });

  it('should list the folders on Home and in "Your saved folders", and go back one screen at a time', async () => {
    const shownFolders = () => FOLDERS.filter((f) => host.querySelector('.panel-body')!.textContent!.includes(f.name));
    expect(shownFolders()).toHaveLength(4); // Home shows only the first ones

    await click(button('.section-heading .filter-link')); // See all
    expect(title()).toBe('Your saved folders');
    expect(host.querySelector('.home-search')).toBeNull();
    expect(host.querySelectorAll('.folders-grid button')).toHaveLength(5);

    await click(host.querySelectorAll<HTMLButtonElement>('.folders-grid button')[1]);
    http
      .expectOne((req) => req.url === FOLDER_ENDPOINTS.savedRoutes && req.params.get('folderId') === '2')
      .flush([{ id: 7, name: 'Sella Ronda' }]);
    await fixture.whenStable();
    expect(title()).toBe('Weekend rides');
    expect(host.querySelector('.panel-body')?.textContent).toContain('Sella Ronda');

    await click(button('.panel-back'));
    expect(title()).toBe('Your saved folders');
    await click(button('.panel-back'));
    expect(sidebar.screen().view).toBe('home');
  });

  it('should open Route stats for a new route and go back to the screen it came from', async () => {
    await click(button('.home-search'));
    TestBed.inject(RoutePlannerService).route.set({
      points: [
        { lat: 41.89, lon: 12.49 },
        { lat: 41.9, lon: 12.45 },
      ],
      distanceMeters: 4093.9,
      durationSeconds: 3276.4,
    });
    await fixture.whenStable();
    http.expectOne((req) => req.url === OPEN_METEO_ELEVATION_URL).flush({ elevation: [21, 48] });
    await fixture.whenStable();

    expect(title()).toBe('Route stats');
    expect(host.querySelector('.route-caption')?.textContent).toContain('Created route');

    await click(button('.panel-back'));
    expect(sidebar.screen().view).toBe('search');
    await click(button('.panel-back'));
    expect(sidebar.screen().view).toBe('home');
  });

  it('should leave Route stats when its route is cleared', async () => {
    sidebar.showTrack(GPX_TRACK, []);
    await fixture.whenStable();
    expect(title()).toBe('Route stats');

    sidebar.clearSelection();
    await fixture.whenStable();
    expect(sidebar.screen().view).toBe('home');
  });

  it('should keep the current screen when the sidebar is collapsed and opened again', async () => {
    await click(button('.section-heading .filter-link'));
    expect(button('.panel-close').getAttribute('aria-label')).toBe('Collapse sidebar');

    await click(button('.panel-close'));
    expect(sidebar.isOpen()).toBe(false);

    sidebar.open();
    await fixture.whenStable();
    expect(title()).toBe('Your saved folders');
  });
});
