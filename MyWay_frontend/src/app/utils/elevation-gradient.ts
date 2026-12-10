
export interface GradientPiece {
  /** Points of the piece, as [lat, lon]; consecutive pieces share their boundary point */
  points: [number, number][];
  color: string;
}

const EARTH_RADIUS_M = 6371000;
/** Length of the stretches the slope is measured on. Shorter = more detail, but more lines on the map */
const CHUNK_METERS = 150;
/** Number of points averaged to smooth the noisy GPS elevations */
const SMOOTHING_WINDOW = 5;
/** Slope (in %) at or above which the color is the steepest one */
const MAX_GRADE_PERCENT = 15;
/** Colors are rounded to this many steps, so neighbouring stretches merge into one line */
const COLOR_STEPS = 10;

type Rgb = [number, number, number];
const GREEN: Rgb = [16, 185, 129]; // #10b981
const YELLOW: Rgb = [250, 204, 21]; // #facc15
const RED: Rgb = [239, 68, 68]; // #ef4444

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mix(from: Rgb, to: Rgb, t: number): Rgb {
  return [lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)];
}

function toHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/** Color for a slope in percent (uphill and downhill count the same): green -> yellow -> red */
export function gradeColor(gradePercent: number): string {
  const raw = Math.min(Math.abs(gradePercent) / MAX_GRADE_PERCENT, 1);
  const t = Math.round(raw * COLOR_STEPS) / COLOR_STEPS;
  return toHex(t < 0.5 ? mix(GREEN, YELLOW, t * 2) : mix(YELLOW, RED, (t - 0.5) * 2));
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
 * Pieces of the track colored by slope, or null when the elevations are missing
 * (the caller then draws the track with its normal color).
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

    const color = gradeColor(covered > 0 ? ((ele[i] - ele[start]) / covered) * 100 : 0);
    const chunk = points.slice(start, i + 1);
    const last = pieces[pieces.length - 1];
    if (last && last.color === color) {
      last.points.push(...chunk.slice(1)); // same color as before: extend the previous line
    } else {
      pieces.push({ points: chunk, color });
    }
    start = i;
    covered = 0;
  }
  return pieces;
}
