import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export interface InterfaceTheme {
  id: string;
  label: string;
  swatch: string;
  primary: string;
  primarySurface: string;
  primaryDeep: string;
  brand: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentBorder: string;
  accentRing: string;
  accentText: string;
}

export const INTERFACE_THEMES: readonly InterfaceTheme[] = [
  {
    id: 'navy',
    label: 'Navy',
    swatch: '#2563eb',
    primary: '#1f2a44',
    primarySurface: '#253352',
    primaryDeep: '#1a233a',
    brand: '#4fc3f7',
    accent: '#2563eb',
    accentHover: '#1d4ed8',
    accentSoft: '#eff6ff',
    accentBorder: '#bfdbfe',
    accentRing: 'rgba(37, 99, 235, 0.25)',
    accentText: '#1e3a8a',
  },
  {
    id: 'forest',
    label: 'Forest',
    swatch: '#15803d',
    primary: '#1b3a2d',
    primarySurface: '#234a3a',
    primaryDeep: '#152e24',
    brand: '#6ee7b7',
    accent: '#15803d',
    accentHover: '#166534',
    accentSoft: '#f0fdf4',
    accentBorder: '#bbf7d0',
    accentRing: 'rgba(21, 128, 61, 0.24)',
    accentText: '#14532d',
  },
  {
    id: 'teal',
    label: 'Teal',
    swatch: '#0f766e',
    primary: '#163a40',
    primarySurface: '#1e4b52',
    primaryDeep: '#112e33',
    brand: '#5eead4',
    accent: '#0f766e',
    accentHover: '#115e59',
    accentSoft: '#f0fdfa',
    accentBorder: '#99f6e4',
    accentRing: 'rgba(15, 118, 110, 0.24)',
    accentText: '#134e4a',
  },
  {
    id: 'violet',
    label: 'Violet',
    swatch: '#7c3aed',
    primary: '#16121d',
    primarySurface: '#211b2c',
    primaryDeep: '#100d16',
    brand: '#c4b5fd',
    accent: '#7c3aed',
    accentHover: '#6d28d9',
    accentSoft: '#f5f3ff',
    accentBorder: '#ddd6fe',
    accentRing: 'rgba(124, 58, 237, 0.28)',
    accentText: '#4c1d95',
  },
  {
    id: 'burgundy',
    label: 'Burgundy',
    swatch: '#be123c',
    primary: '#3b1d2a',
    primarySurface: '#4c2637',
    primaryDeep: '#2e1520',
    brand: '#fda4af',
    accent: '#be123c',
    accentHover: '#9f1239',
    accentSoft: '#fff1f2',
    accentBorder: '#fecdd3',
    accentRing: 'rgba(190, 18, 60, 0.24)',
    accentText: '#881337',
  },
  {
    id: 'charcoal',
    label: 'Charcoal',
    swatch: '#475569',
    primary: '#27272a',
    primarySurface: '#323236',
    primaryDeep: '#1d1d20',
    brand: '#d4d4d8',
    accent: '#475569',
    accentHover: '#334155',
    accentSoft: '#f8fafc',
    accentBorder: '#cbd5e1',
    accentRing: 'rgba(71, 85, 105, 0.24)',
    accentText: '#1e293b',
  },
];

export const DEFAULT_THEME_ID = INTERFACE_THEMES[0].id;
export const THEME_STORAGE_KEY = 'myway.interfaceTheme';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  readonly themes = INTERFACE_THEMES;
  readonly activeTheme = signal<InterfaceTheme>(INTERFACE_THEMES[0]);

  constructor() {
    const saved = this.loadSavedTheme();
    this.activeTheme.set(saved);
    this.applyToRoot(saved);
  }

  public setTheme(themeId: string): void {
    const theme = INTERFACE_THEMES.find((t) => t.id === themeId);
    if (!theme) return;
    this.activeTheme.set(theme);
    this.applyToRoot(theme);
    this.persistThemeId(theme.id);
  }

  public reset(): void {
    this.setTheme(DEFAULT_THEME_ID);
  }

  public isDefault(): boolean {
    return this.activeTheme().id === DEFAULT_THEME_ID;
  }

  private applyToRoot(theme: InterfaceTheme): void {
    const rootStyle = this.document.documentElement.style;
    rootStyle.setProperty('--ui-primary', theme.primary);
    rootStyle.setProperty('--ui-primary-surface', theme.primarySurface);
    rootStyle.setProperty('--ui-primary-deep', theme.primaryDeep);
    rootStyle.setProperty('--ui-brand', theme.brand);
    rootStyle.setProperty('--ui-accent', theme.accent);
    rootStyle.setProperty('--ui-accent-hover', theme.accentHover);
    rootStyle.setProperty('--ui-accent-soft', theme.accentSoft);
    rootStyle.setProperty('--ui-accent-border', theme.accentBorder);
    rootStyle.setProperty('--ui-accent-ring', theme.accentRing);
    rootStyle.setProperty('--ui-accent-text', theme.accentText);
  }

  private loadSavedTheme(): InterfaceTheme {
    try {
      const storedId = localStorage.getItem(THEME_STORAGE_KEY);
      if (storedId) {
        const match = INTERFACE_THEMES.find((t) => t.id === storedId);
        if (match) return match;
      }
    } catch {
      // Ignore storage access errors (e.g. private browsing restrictions)
    }
    return INTERFACE_THEMES[0];
  }

  private persistThemeId(themeId: string): void {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {
      // Ignore storage write errors
    }
  }
}
