import { describe, expect, it } from 'vitest';
import {
  calculateRouteDifficulty,
  categoryDifficultyGuide,
  describeDifficultyForCategory,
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

  it('should normalize backend difficulty values and build readable descriptions', () => {
    expect(normalizeRouteDifficulty('EASY')).toBe('easy');
    expect(normalizeRouteDifficulty('MEDIUM')).toBe('intermediate');
    expect(normalizeRouteDifficulty('HARD')).toBe('hard');

    expect(describeDifficultyForCategory('cycling', 'easy')).toContain('Easy for Cycling');
    expect(describeDifficultyForCategory('hiking', 'hard')).toContain('15+ km');
    expect(categoryDifficultyGuide('running')).toContain('Running scale');
  });
});
