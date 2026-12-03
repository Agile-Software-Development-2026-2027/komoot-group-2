import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ExplorePage } from './explore-page';
import { RoutePublishingService, NearbyRoute } from '../services/route-publishing.service';
import { LocationService } from '../services/location.service';

const MOCK_ROUTES: NearbyRoute[] = [
  {
    id: 1,
    name: 'Mountain Climb',
    category: 'HIKING',
    difficulty: 'HARD',
    distanceMeters: 12000,
    estimatedTimeInMinutes: 240,
    publisherUsername: 'alpinist',
    pictureUrl: null,
    startLatitude: 42.5,
    startLongitude: 12.5,
    distanceFromUserKm: 25.0,
    elevationGain: 850,
  },
  {
    id: 2,
    name: 'City Walk',
    category: 'WALKING',
    difficulty: 'EASY',
    distanceMeters: 3000,
    estimatedTimeInMinutes: 45,
    publisherUsername: 'walker',
    pictureUrl: null,
    startLatitude: 42.1,
    startLongitude: 12.2,
    distanceFromUserKm: 5.0,
    elevationGain: 30,
  },
  {
    id: 3,
    name: 'Valley Ride',
    category: 'CYCLING',
    difficulty: 'MEDIUM',
    distanceMeters: 25000,
    estimatedTimeInMinutes: 90,
    publisherUsername: 'cyclist',
    pictureUrl: null,
    startLatitude: 42.8,
    startLongitude: 12.8,
    distanceFromUserKm: 50.0,
    elevationGain: 300,
  },
];

describe('ExplorePage (SCRUM-79)', () => {
  let component: ExplorePage;
  let fixture: ComponentFixture<ExplorePage>;
  let publishingServiceMock: { getNearbyRoutes: ReturnType<typeof vi.fn>; getPublicRoutes: ReturnType<typeof vi.fn> };
  let locationServiceMock: { getUserLocation: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    publishingServiceMock = {
      getNearbyRoutes: vi.fn().mockReturnValue(of(MOCK_ROUTES)),
      getPublicRoutes: vi.fn().mockReturnValue(of(MOCK_ROUTES)),
    };

    locationServiceMock = {
      getUserLocation: vi.fn().mockResolvedValue({
        position: { lat: 42.0, lon: 12.0 },
        isFallback: false,
      }),
    };

    await TestBed.configureTestingModule({
      imports: [ExplorePage],
      providers: [
        provideRouter([]),
        { provide: RoutePublishingService, useValue: publishingServiceMock },
        { provide: LocationService, useValue: locationServiceMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ExplorePage);
    component = fixture.componentInstance;
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('should load nearby routes by default using user location (AC 1)', () => {
    expect(locationServiceMock.getUserLocation).toHaveBeenCalled();
    expect(publishingServiceMock.getNearbyRoutes).toHaveBeenCalledWith({ lat: 42.0, lon: 12.0 });
    expect(component['routes']().length).toBe(3);
  });

  it('should sort routes by default according to proximity (nearby)', () => {
    const list = component['filteredAndSortedRoutes']();
    expect(list[0].id).toBe(2); // 5 km
    expect(list[1].id).toBe(1); // 25 km
    expect(list[2].id).toBe(3); // 50 km
  });

  it('should sort routes by difficulty (Easy to Hard) (AC 2)', () => {
    component['sortBy'].set('difficulty-asc');
    const list = component['filteredAndSortedRoutes']();
    expect(list[0].difficulty).toBe('EASY');
    expect(list[1].difficulty).toBe('MEDIUM');
    expect(list[2].difficulty).toBe('HARD');
  });

  it('should sort routes by distance (Short to Long) (AC 2)', () => {
    component['sortBy'].set('distance-asc');
    const list = component['filteredAndSortedRoutes']();
    expect(list[0].id).toBe(2); // 3000 m
    expect(list[1].id).toBe(1); // 12000 m
    expect(list[2].id).toBe(3); // 25000 m
  });

  it('should sort routes by elevation gain (High to Low) (AC 2)', () => {
    component['sortBy'].set('elevation-desc');
    const list = component['filteredAndSortedRoutes']();
    expect(list[0].id).toBe(1); // 850 m
    expect(list[1].id).toBe(3); // 300 m
    expect(list[2].id).toBe(2); // 30 m
  });

  it('should filter routes by category and search keyword', () => {
    component['selectedCategory'].set('HIKING');
    expect(component['filteredAndSortedRoutes']().length).toBe(1);
    expect(component['filteredAndSortedRoutes']()[0].name).toBe('Mountain Climb');

    component['selectedCategory'].set('ALL');
    component['searchQuery'].set('ride');
    expect(component['filteredAndSortedRoutes']().length).toBe(1);
    expect(component['filteredAndSortedRoutes']()[0].name).toBe('Valley Ride');
  });

  it('should show "No routes match the selected filters" message when filter yields 0 results (AC 3)', () => {
    component['searchQuery'].set('non-existing-route-name');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const noMatchBox = host.querySelector('.no-match-box');
    expect(noMatchBox).not.toBeNull();
    expect(noMatchBox?.textContent).toContain('No routes match the selected filters');
  });

  it('should reset filters when clicking reset button', () => {
    component['searchQuery'].set('something');
    component['selectedCategory'].set('CYCLING');
    component['selectedDifficulty'].set('HARD');
    expect(component['hasActiveFilters']()).toBe(true);

    component['resetFilters']();
    expect(component['searchQuery']()).toBe('');
    expect(component['selectedCategory']()).toBe('ALL');
    expect(component['selectedDifficulty']()).toBe('ALL');
    expect(component['hasActiveFilters']()).toBe(false);
  });

  it('should render filtered and sorted route cards in the DOM', () => {
    const host = fixture.nativeElement as HTMLElement;

    // Default sort is nearby: City Walk (5km), Mountain Climb (25km), Valley Ride (50km)
    let names = Array.from(host.querySelectorAll('.route-card-name')).map((el) => el.textContent?.trim());
    expect(names).toEqual(['City Walk', 'Mountain Climb', 'Valley Ride']);

    // Sort by elevation descending: Mountain Climb (850), Valley Ride (300), City Walk (30)
    component['sortBy'].set('elevation-desc');
    fixture.detectChanges();
    names = Array.from(host.querySelectorAll('.route-card-name')).map((el) => el.textContent?.trim());
    expect(names).toEqual(['Mountain Climb', 'Valley Ride', 'City Walk']);

    // Filter by category: only HIKING -> Mountain Climb
    component['selectedCategory'].set('HIKING');
    fixture.detectChanges();
    names = Array.from(host.querySelectorAll('.route-card-name')).map((el) => el.textContent?.trim());
    expect(names).toEqual(['Mountain Climb']);
  });
});