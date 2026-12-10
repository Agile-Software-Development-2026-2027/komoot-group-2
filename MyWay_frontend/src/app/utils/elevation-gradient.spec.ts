import { elevationGradientPieces, gradeColor } from './elevation-gradient';

/** A straight track going north: one point every ~222 m, climbing `climbPerStep` meters at each point */
function track(steps: number, climbPerStep: number) {
  const points: [number, number][] = [];
  const elevations: number[] = [];
  for (let i = 0; i < steps; i++) {
    points.push([43 + i * 0.002, 11]);
    elevations.push(100 + i * climbPerStep);
  }
  return { points, elevations };
}

describe('gradeColor', () => {
  it('goes from green (flat) to red (steep) and stops at the steepest color', () => {
    expect(gradeColor(0)).toBe('#10b981');
    expect(gradeColor(15)).toBe('#ef4444');
    expect(gradeColor(40)).toBe('#ef4444');
  });

  it('treats downhill like uphill', () => {
    expect(gradeColor(-8)).toBe(gradeColor(8));
  });
});

describe('elevationGradientPieces', () => {
  it('returns null without elevations, so the track keeps its normal color', () => {
    expect(elevationGradientPieces([[43, 11], [43.01, 11]])).toBeNull();
  });

  it('returns null when fewer than two elevations are real', () => {
    expect(elevationGradientPieces([[43, 11], [43.01, 11]], [5, null])).toBeNull();
  });

  it('draws a flat track as a single green line', () => {
    const { points, elevations } = track(20, 0);
    const pieces = elevationGradientPieces(points, elevations)!;
    expect(pieces.length).toBe(1);
    expect(pieces[0].color).toBe('#10b981');
    expect(pieces[0].points.length).toBe(20);
  });

  it('colors a steep stretch red', () => {
    const { points, elevations } = track(20, 40);
    const pieces = elevationGradientPieces(points, elevations)!;
    expect(pieces.some((p) => p.color === '#ef4444')).toBe(true);
  });

  it('makes consecutive pieces share their boundary point', () => {
    const { points, elevations } = track(20, 40);
    const pieces = elevationGradientPieces(points, elevations)!;
    for (let i = 1; i < pieces.length; i++) {
      expect(pieces[i].points[0]).toEqual(pieces[i - 1].points[pieces[i - 1].points.length - 1]);
    }
  });
});