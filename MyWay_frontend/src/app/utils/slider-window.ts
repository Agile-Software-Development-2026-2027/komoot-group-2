/** The part of the range a slider shows. It moves when the user reaches one of its ends. */
export interface SliderWindow {
  min: number;
  max: number;
}

export function startWindow(min: number, span: number): SliderWindow {
  return { min, max: span };
}

/**
 * When the value reaches an end of the window, returns a new window with the value in the
 * middle (the slider "goes on" by `span`). Returns null when nothing has to move.
 */
export function moveWindow(
  win: SliderWindow,
  value: number,
  globalMin: number,
  span: number,
): SliderWindow | null {
  const atEnd = value >= win.max;
  const atStart = value <= win.min && win.min > globalMin;
  if (!atEnd && !atStart) return null;
  return { min: Math.max(globalMin, value - span), max: value + span };
}