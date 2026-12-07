import type { RouteCategory, RouteDifficulty } from '../services/gpx.service';

export interface CategoryDifficultyThresholds {
  label: string;
  intermediateDistanceMeters: number;
  hardDistanceMeters: number;
  intermediateAscentMeters: number;
  hardAscentMeters: number;
}

/**
 * Category-specific difficulty thresholds (kept in sync with backend RouteDifficultyCalculator).
 * A route is Easy when below both intermediate thresholds, Hard when at or above either hard
 * threshold, and Intermediate otherwise.
 */
export const CATEGORY_DIFFICULTY_THRESHOLDS: Record<RouteCategory, CategoryDifficultyThresholds> = {
  walking: {
    label: 'Walking',
    intermediateDistanceMeters: 4_000,
    hardDistanceMeters: 10_000,
    intermediateAscentMeters: 100,
    hardAscentMeters: 300,
  },
  hiking: {
    label: 'Hiking',
    intermediateDistanceMeters: 7_000,
    hardDistanceMeters: 15_000,
    intermediateAscentMeters: 250,
    hardAscentMeters: 700,
  },
  running: {
    label: 'Running',
    intermediateDistanceMeters: 5_000,
    hardDistanceMeters: 15_000,
    intermediateAscentMeters: 150,
    hardAscentMeters: 450,
  },
  cycling: {
    label: 'Cycling',
    intermediateDistanceMeters: 25_000,
    hardDistanceMeters: 60_000,
    intermediateAscentMeters: 300,
    hardAscentMeters: 900,
  },
};

/**
 * Calculates route difficulty taking into account the route category, distance (metres)
 * and optional total ascent (metres).
 */
export function calculateRouteDifficulty(
  distanceMeters: number,
  category: RouteCategory = 'hiking',
  ascentMeters?: number | null,
): RouteDifficulty {
  const safeDistance = Math.max(0, distanceMeters);
  const safeAscent = ascentMeters !== null && ascentMeters !== undefined ? Math.max(0, ascentMeters) : 0;
  const thresholds = CATEGORY_DIFFICULTY_THRESHOLDS[category] ?? CATEGORY_DIFFICULTY_THRESHOLDS.hiking;

  if (safeDistance >= thresholds.hardDistanceMeters || safeAscent >= thresholds.hardAscentMeters) {
    return 'hard';
  }
  if (safeDistance >= thresholds.intermediateDistanceMeters || safeAscent >= thresholds.intermediateAscentMeters) {
    return 'intermediate';
  }
  return 'easy';
}

/** Normalizes backend difficulty values (e.g. "MEDIUM") into UI RouteDifficulty values. */
export function normalizeRouteDifficulty(raw: string): RouteDifficulty {
  const lower = raw.toLowerCase();
  if (lower === 'easy') return 'easy';
  if (lower === 'hard') return 'hard';
  return 'intermediate';
}

/** Human-readable explanation of what a difficulty level means for a specific category. */
export function describeDifficultyForCategory(category: RouteCategory, difficulty: RouteDifficulty): string {
  const t = CATEGORY_DIFFICULTY_THRESHOLDS[category] ?? CATEGORY_DIFFICULTY_THRESHOLDS.hiking;
  const midKm = Math.round(t.intermediateDistanceMeters / 1000);
  const hardKm = Math.round(t.hardDistanceMeters / 1000);

  if (difficulty === 'easy') {
    return `Easy for ${t.label} (< ${midKm} km and < ${t.intermediateAscentMeters} m ascent)`;
  }
  if (difficulty === 'hard') {
    return `Hard for ${t.label} (${hardKm}+ km or ${t.hardAscentMeters}+ m ascent)`;
  }
  return `Intermediate for ${t.label} (${midKm}–${hardKm} km or ${t.intermediateAscentMeters}–${t.hardAscentMeters} m ascent)`;
}

/** Short scale summary shown when choosing a route's category and difficulty. */
export function categoryDifficultyGuide(category: RouteCategory): string {
  const t = CATEGORY_DIFFICULTY_THRESHOLDS[category] ?? CATEGORY_DIFFICULTY_THRESHOLDS.hiking;
  const midKm = Math.round(t.intermediateDistanceMeters / 1000);
  const hardKm = Math.round(t.hardDistanceMeters / 1000);
  return `${t.label} scale — Easy: < ${midKm} km / < ${t.intermediateAscentMeters} m · Intermediate: < ${hardKm} km / < ${t.hardAscentMeters} m · Hard: ${hardKm}+ km or ${t.hardAscentMeters}+ m`;
}
