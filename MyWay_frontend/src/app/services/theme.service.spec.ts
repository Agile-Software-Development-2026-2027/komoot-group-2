import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_ID,
  INTERFACE_THEMES,
  MAP_COLOR_OPTIONS,
  ROUTE_COLOR_STORAGE_KEY,
  THEME_STORAGE_KEY,
  ThemeService,
  WAYPOINT_COLOR_STORAGE_KEY,
} from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
  });

  it('defaults to the classic navy theme and applies CSS variables to :root', () => {
    const service = TestBed.inject(ThemeService);
    const defaultTheme = INTERFACE_THEMES[0];

    expect(service.activeTheme().id).toBe(DEFAULT_THEME_ID);
    expect(service.isDefault()).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--ui-primary')).toBe(defaultTheme.primary);
    expect(document.documentElement.style.getPropertyValue('--ui-accent')).toBe(defaultTheme.accent);
  });

  it('updates active theme, CSS variables, and localStorage when setTheme is called', () => {
    const service = TestBed.inject(ThemeService);
    const forest = INTERFACE_THEMES.find((t) => t.id === 'forest')!;

    service.setTheme('forest');

    expect(service.activeTheme()).toEqual(forest);
    expect(service.isDefault()).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('forest');
    expect(document.documentElement.style.getPropertyValue('--ui-primary')).toBe(forest.primary);
    expect(document.documentElement.style.getPropertyValue('--ui-accent')).toBe(forest.accent);
  });

  it('ignores unknown theme ids', () => {
    const service = TestBed.inject(ThemeService);
    service.setTheme('forest');

    service.setTheme('non-existent');

    expect(service.activeTheme().id).toBe('forest');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('forest');
  });

  it('restores a previously saved theme on initialization', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'teal');

    const service = TestBed.inject(ThemeService);
    const teal = INTERFACE_THEMES.find((t) => t.id === 'teal')!;

    expect(service.activeTheme().id).toBe('teal');
    expect(document.documentElement.style.getPropertyValue('--ui-primary')).toBe(teal.primary);
  });

  it('falls back to the default theme if localStorage contains an invalid id', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'corrupted-id');

    const service = TestBed.inject(ThemeService);

    expect(service.activeTheme().id).toBe(DEFAULT_THEME_ID);
  });

  it('resets back to the default theme', () => {
    const service = TestBed.inject(ThemeService);
    service.setTheme('burgundy');
    service.setRouteColor('crimson');
    service.setWaypointColor('violet');

    service.reset();

    expect(service.activeTheme().id).toBe(DEFAULT_THEME_ID);
    expect(service.routeColor()).toBeNull();
    expect(service.waypointColor()).toBeNull();
    expect(service.isDefault()).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(DEFAULT_THEME_ID);
    expect(localStorage.getItem(ROUTE_COLOR_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(WAYPOINT_COLOR_STORAGE_KEY)).toBeNull();
  });

  it('persists and resolves custom map route and waypoint colors', () => {
    const service = TestBed.inject(ThemeService);
    const crimson = MAP_COLOR_OPTIONS.find((c) => c.id === 'crimson')!;
    const violet = MAP_COLOR_OPTIONS.find((c) => c.id === 'violet')!;

    expect(service.resolveRouteColor('#10b981')).toBe('#10b981');

    service.setRouteColor('crimson');
    service.setWaypointColor('violet');

    expect(service.routeColor()).toEqual(crimson);
    expect(service.waypointColor()).toEqual(violet);
    expect(service.isDefault()).toBe(false);
    expect(service.resolveRouteColor('#10b981')).toBe(crimson.color);
    expect(localStorage.getItem(ROUTE_COLOR_STORAGE_KEY)).toBe('crimson');
    expect(localStorage.getItem(WAYPOINT_COLOR_STORAGE_KEY)).toBe('violet');
  });

  it('restores saved map colors on initialization and ignores invalid ids', () => {
    localStorage.setItem(ROUTE_COLOR_STORAGE_KEY, 'emerald');
    localStorage.setItem(WAYPOINT_COLOR_STORAGE_KEY, 'invalid-color');

    const service = TestBed.inject(ThemeService);

    expect(service.routeColor()?.id).toBe('emerald');
    expect(service.waypointColor()).toBeNull();

    service.setRouteColor('unknown');
    expect(service.routeColor()?.id).toBe('emerald');
  });
});
