import { describe, expect, it } from 'vitest';
import {
  calculateRouteDifficulty,
  categoryDifficultyGuide,
  describeDifficultyForCategory,
  normalizeRouteCategory,
  normalizeRouteDifficulty,
} from './route-difficulty';

describe('route-difficulty', () => {
  it('should compute different difficulties for the same distance depending on the category', () => {
    // 12 km flat: hard for walking, intermediate for hiking/running, easy for cycling
    expect(calculateRouteDifficulty(12_000, 'walking', 50)).toBe('hard');
    expect(calculateRouteDifficulty(12_000, 'hiking', 50)).toBe('intermediate');
    expect(calculateRouteDifficulty(12_000, 'running', 50)).toBe('intermediate');
    expect(calculateRouteDifficulty(12_000, 'cycling', 50)).toBe('easy');
  });

  it('should distinguish walking, hiking, running and cycling thresholds on distance', () => {
    // 6 km flat: intermediate for walking & running, easy for hiking & cycling
    expect(calculateRouteDifficulty(6_000, 'walking')).toBe('intermediate');
    expect(calculateRouteDifficulty(6_000, 'running')).toBe('intermediate');
    expect(calculateRouteDifficulty(6_000, 'hiking')).toBe('easy');
    expect(calculateRouteDifficulty(6_000, 'cycling')).toBe('easy');

    // 45 km flat: intermediate for cycling, hard for all foot categories
    expect(calculateRouteDifficulty(45_000, 'cycling')).toBe('intermediate');
    expect(calculateRouteDifficulty(45_000, 'hiking')).toBe('hard');
    expect(calculateRouteDifficulty(45_000, 'running')).toBe('hard');
    expect(calculateRouteDifficulty(45_000, 'walking')).toBe('hard');

    // 65 km flat: hard even for cycling
    expect(calculateRouteDifficulty(65_000, 'cycling')).toBe('hard');
  });

  it('should upgrade difficulty when elevation ascent exceeds the category threshold', () => {
    // Short 4 km trail with 750 m ascent: hard for hiking, intermediate for cycling
    expect(calculateRouteDifficulty(4_000, 'hiking', 750)).toBe('hard');
    expect(calculateRouteDifficulty(4_000, 'cycling', 750)).toBe('intermediate');

    // 4 km with 950 m ascent: hard even for cycling
    expect(calculateRouteDifficulty(4_000, 'cycling', 950)).toBe('hard');
  });

  it('should upgrade difficulty when duration exceeds the category threshold', () => {
    // 3 km flat taking 2.5 h (9000 s): intermediate for hiking (> 2 h), hard for running (> 2 h)
    expect(calculateRouteDifficulty(3_000, 'hiking', 20, 2.5 * 3600)).toBe('intermediate');
    expect(calculateRouteDifficulty(3_000, 'running', 20, 2.5 * 3600)).toBe('hard');
    expect(calculateRouteDifficulty(3_000, 'cycling', 20, 2.5 * 3600)).toBe('intermediate');

    // 4.5 h (16200 s): hard for hiking and cycling (> 4 h)
    expect(calculateRouteDifficulty(3_000, 'hiking', 20, 4.5 * 3600)).toBe('hard');
    expect(calculateRouteDifficulty(3_000, 'cycling', 20, 4.5 * 3600)).toBe('hard');

    // 1.5 h (5400 s): intermediate for walking (> 1 h), easy for hiking (<= 2 h)
    expect(calculateRouteDifficulty(3_000, 'walking', 20, 1.5 * 3600)).toBe('intermediate');
    expect(calculateRouteDifficulty(3_000, 'hiking', 20, 1.5 * 3600)).toBe('easy');
  });

  it('should normalize backend values and build readable descriptions including duration', () => {
    expect(normalizeRouteDifficulty('EASY')).toBe('easy');
    expect(normalizeRouteDifficulty('MEDIUM')).toBe('intermediate');
    expect(normalizeRouteDifficulty('HARD')).toBe('hard');
    expect(normalizeRouteCategory('CYCLING')).toBe('cycling');
    expect(normalizeRouteCategory(undefined)).toBe('hiking');

    expect(describeDifficultyForCategory('cycling', 'easy')).toContain('Easy for Cycling');
    expect(describeDifficultyForCategory('hiking', 'hard')).toContain('> 15 km');
    expect(describeDifficultyForCategory('hiking', 'hard')).toContain('> 4 h');
    expect(categoryDifficultyGuide('running')).toContain('Running scale');
  });
});
