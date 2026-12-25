export const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

export const roundTenth = (value: number) => Math.round(value * 10) / 10;

/** Rounds to a whole frame at 30 fps (the export rate): trim drags move in frames, not tenths. */
export const roundFrame = (value: number) => Math.round(value * 30) / 30;

/** Formats seconds as `mm:ss.t` (e.g. 00:03.4). */
export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const tenths = Math.round(safe * 10);
  const minutes = Math.floor(tenths / 600);
  const secs = Math.floor((tenths % 600) / 10);
  const frac = tenths % 10;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${frac}`;
}

/** Parses `ss`, `ss.t`, `mm:ss.t` or `hh:mm:ss.t`. Returns null when the input is not a time. */
export function parseTime(input: string): number | null {
  const parts = input.trim().split(':');
  if (parts.length === 0 || parts.length > 3) return null;
  let total = 0;
  for (const part of parts) {
    if (!/^\d+(\.\d*)?$|^\.\d+$/.test(part)) return null;
    total = total * 60 + parseFloat(part);
  }
  return Number.isFinite(total) ? total : null;
}
