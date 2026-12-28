/** The times `DateTime64(3)` holds: 1900-01-01 to 2299-12-31, UTC. */
const MIN_TIME_MS = -2_208_988_800_000;
const MAX_TIME_MS = 10_413_791_999_999;

/** Whether a time in epoch milliseconds is one a store can hold. */
export function inTimeRange(ms: number): boolean {
  return ms >= MIN_TIME_MS && ms <= MAX_TIME_MS;
}
