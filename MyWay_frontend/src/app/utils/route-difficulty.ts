import type { RouteCategory, RouteDifficulty } from '../services/gpx.service';

export interface CategoryDifficultyThresholds {
  label: string;
  intermediateDistanceMeters: number;
  hardDistanceMeters: number;
  intermediateAscentMeters: number;
  hardAscentMeters: number;
  intermediateDurationHours: number;
  hardDurationHours: number;
}

/**
 * Category-specific difficulty thresholds (kept in sync with backend RouteDifficultyCalculator).
 * A route is Easy when at or below all intermediate thresholds, Hard when above any hard
 * threshold (distance, ascent or duration), and Intermediate otherwise.
 */
export const CATEGORY_DIFFICULTY_THRESHOLDS: Record<RouteCategory, CategoryDifficultyThresholds> = {
  walking: {
    label: 'Walking',
    intermediateDistanceMeters: 4_000,
    hardDistanceMeters: 10_000,
    intermediateAscentMeters: 100,
    hardAscentMeters: 300,
    intermediateDurationHours: 1,
    hardDurationHours: 2.5,
  },
  hiking: {
    label: 'Hiking',
    intermediateDistanceMeters: 8_000,
    hardDistanceMeters: 15_000,
    intermediateAscentMeters: 300,
    hardAscentMeters: 700,
    intermediateDurationHours: 2,
    hardDurationHours: 4,
  },
  running: {
    label: 'Running',
    intermediateDistanceMeters: 5_000,
    hardDistanceMeters: 15_000,
    intermediateAscentMeters: 150,
    hardAscentMeters: 450,
    intermediateDurationHours: 1,
    hardDurationHours: 2,
  },
  cycling: {
    label: 'Cycling',
    intermediateDistanceMeters: 25_000,
    hardDistanceMeters: 60_000,
    intermediateAscentMeters: 300,
    hardAscentMeters: 900,
    intermediateDurationHours: 2,
    hardDurationHours: 4,
  },
};

function isAbove(value: number | null | undefined, limit: number): boolean {
  return value !== null && value !== undefined && Number.isFinite(value) && value > limit;
}

/** Normalizes a backend/optional category string into a valid RouteCategory (defaults to hiking). */
export function normalizeRouteCategory(raw?: string | null): RouteCategory {
  const lower = raw?.toLowerCase();
  if (lower === 'walking' || lower === 'hiking' || lower === 'running' || lower === 'cycling') {
    return lower;
  }
  return 'hiking';
}

/**
 * Calculates route difficulty taking into account the route category, distance (metres),
 * optional total ascent (metres) and optional estimated duration (seconds).
 */
export function calculateRouteDifficulty(
  distanceMeters: number | null | undefined,
  category: RouteCategory = 'hiking',
  ascentMeters?: number | null,
  durationSeconds?: number | null,
): RouteDifficulty {
  const safeDistance = distanceMeters == null ? null : Math.max(0, distanceMeters);
  const safeAscent = ascentMeters == null ? null : Math.max(0, ascentMeters);
  const safeHours = durationSeconds == null ? null : Math.max(0, durationSeconds) / 3600;
  const thresholds = CATEGORY_DIFFICULTY_THRESHOLDS[category] ?? CATEGORY_DIFFICULTY_THRESHOLDS.hiking;

  if (
    isAbove(safeDistance, thresholds.hardDistanceMeters) ||
    isAbove(safeAscent, thresholds.hardAscentMeters) ||
    isAbove(safeHours, thresholds.hardDurationHours)
  ) {
    return 'hard';
  }
  if (
    isAbove(safeDistance, thresholds.intermediateDistanceMeters) ||
    isAbove(safeAscent, thresholds.intermediateAscentMeters) ||
    isAbove(safeHours, thresholds.intermediateDurationHours)
  ) {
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
    return `Easy for ${t.label} (≤ ${midKm} km, ≤ ${t.intermediateAscentMeters} m ascent, ≤ ${t.intermediateDurationHours} h)`;
  }
  if (difficulty === 'hard') {
    return `Hard for ${t.label} (> ${hardKm} km, > ${t.hardAscentMeters} m ascent, or > ${t.hardDurationHours} h)`;
  }
  return `Intermediate for ${t.label} (${midKm}–${hardKm} km, ${t.intermediateAscentMeters}–${t.hardAscentMeters} m ascent, or ${t.intermediateDurationHours}–${t.hardDurationHours} h)`;
}

/** Short scale summary shown when choosing a route's category and difficulty. */
export function categoryDifficultyGuide(category: RouteCategory): string {
  const t = CATEGORY_DIFFICULTY_THRESHOLDS[category] ?? CATEGORY_DIFFICULTY_THRESHOLDS.hiking;
  const midKm = Math.round(t.intermediateDistanceMeters / 1000);
  const hardKm = Math.round(t.hardDistanceMeters / 1000);
  return `${t.label} scale — Easy: ≤ ${midKm} km / ≤ ${t.intermediateAscentMeters} m / ≤ ${t.intermediateDurationHours} h · Intermediate: ≤ ${hardKm} km / ≤ ${t.hardAscentMeters} m / ≤ ${t.hardDurationHours} h · Hard: > ${hardKm} km, > ${t.hardAscentMeters} m or > ${t.hardDurationHours} h`;
}
