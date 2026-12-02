import { describe, expect, it } from 'vitest';
import { moveWindow, startWindow } from './slider-window';

describe('slider window', () => {
  it('does not move while the value is inside the window', () => {
    expect(moveWindow(startWindow(1, 50), 20, 1, 50)).toBeNull();
  });

  it('goes on by one span when the value reaches the end', () => {
    expect(moveWindow(startWindow(1, 50), 50, 1, 50)).toEqual({ min: 1, max: 100 });
    expect(moveWindow({ min: 1, max: 100 }, 100, 1, 50)).toEqual({ min: 50, max: 150 });
  });

  it('goes back when the value reaches the start of a moved window', () => {
    expect(moveWindow({ min: 50, max: 150 }, 50, 1, 50)).toEqual({ min: 1, max: 100 });
  });

  it('does not go below the global minimum', () => {
    expect(moveWindow({ min: 1, max: 100 }, 1, 1, 50)).toBeNull();
  });
});