/**
 * Injectable clock — every schedule, "today", timestamp, and id decision
 * goes through now() so tests can freeze time.
 */
let _now: () => number = () => Date.now();

export function now(): number {
  return _now();
}

/** Test-only: override the clock. Pass null to restore wall clock. */
export function setNow(fn: (() => number) | null): void {
  _now = fn ?? (() => Date.now());
}
