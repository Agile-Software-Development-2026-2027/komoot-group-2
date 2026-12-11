/**
 * Splits a track into pieces and gives each one a "level" from its slope (elevation change over distance):
 * 0 = flat, 1 = steep. The level is then turned into a shade of the color chosen for the route
 * (light when flat, the color itself when moderate, dark when steep).
 */

export interface GradientPiece {
  /** Points of the piece, as [lat, lon]; consecutive pieces share their boundary point */
  points: [number, number][];
  /** 0 (flat) to 1 (steepest), rounded to a few steps */
  level: number;
}

const EARTH_RADIUS_M = 6371000;
/** Length of the stretches the slope is measured on. Shorter = more detail, but more lines on the map */
const CHUNK_METERS = 150;
/** Number of points averaged to smooth the noisy GPS elevations */
const SMOOTHING_WINDOW = 5;
/** Slope (in %) at or above which the level is the steepest one */
const MAX_GRADE_PERCENT = 15;
/** Levels are rounded to this many steps, so neighbouring stretches merge into one line */
const LEVEL_STEPS = 10;
/** How much the flat shade is mixed with white, and the steep shade with black */
const LIGHTEN = 0.55;
const DARKEN = 0.45;

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mix(from: Rgb, to: Rgb, t: number): Rgb {
  return [lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)];
}

function toHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return match ? [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)] : null;
}

/** Level (0 to 1) for a slope in percent; uphill and downhill count the same */
export function slopeLevel(gradePercent: number): number {
  const raw = Math.min(Math.abs(gradePercent) / MAX_GRADE_PERCENT, 1);
  return Math.round(raw * LEVEL_STEPS) / LEVEL_STEPS;
}

/** Shade of a '#rrggbb' color for a level: 0 = light, 0.5 = the color itself, 1 = dark */
export function shadeColor(baseColor: string, level: number): string {
  const base = parseHex(baseColor);
  if (!base) return baseColor;

  const t = Math.min(Math.max(level, 0), 1);
  const light = mix(base, WHITE, LIGHTEN);
  const dark = mix(base, BLACK, DARKEN);
  return toHex(t < 0.5 ? mix(light, base, t * 2) : mix(base, dark, (t - 0.5) * 2));
}

function distanceMeters(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Fills the missing elevations and smooths the values; null when there are fewer than 2 real ones */
function cleanElevations(elevations: (number | null)[]): number[] | null {
  if (elevations.filter((e) => e !== null).length < 2) return null;

  const filled: number[] = [];
  let previous = elevations.find((e): e is number => e !== null)!;
  for (const e of elevations) {
    previous = e ?? previous;
    filled.push(previous);
  }

  const half = Math.floor(SMOOTHING_WINDOW / 2);
  return filled.map((_, i) => {
    const from = Math.max(0, i - half);
    const to = Math.min(filled.length - 1, i + half);
    let sum = 0;
    for (let j = from; j <= to; j++) sum += filled[j];
    return sum / (to - from + 1);
  });
}

/**
 * Pieces of the track with their slope level, or null when the elevations are missing
 * (the caller then draws the track with a single color).
 */
export function elevationGradientPieces(
  points: [number, number][],
  elevations?: (number | null)[],
): GradientPiece[] | null {
  if (!elevations || points.length < 2 || elevations.length !== points.length) return null;
  const ele = cleanElevations(elevations);
  if (!ele) return null;

  const pieces: GradientPiece[] = [];
  let start = 0;
  let covered = 0;
  for (let i = 1; i < points.length; i++) {
    covered += distanceMeters(points[i - 1], points[i]);
    if (covered < CHUNK_METERS && i < points.length - 1) continue;

    const level = slopeLevel(covered > 0 ? ((ele[i] - ele[start]) / covered) * 100 : 0);
    const chunk = points.slice(start, i + 1);
    const last = pieces[pieces.length - 1];
    if (last && last.level === level) {
      last.points.push(...chunk.slice(1)); // same level as before: extend the previous line
    } else {
      pieces.push({ points: chunk, level });
    }
    start = i;
    covered = 0;
  }
  return pieces;
}