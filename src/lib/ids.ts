import { now } from "./clock.js";

let seq = 0;

/** Deterministic ids (no Math.random) — clock + sequence. */
export function newId(prefix: string): string {
  seq += 1;
  return `${prefix}_${now()}_${seq}`;
}

/** Test-only reset. */
export function _resetIdSeq(): void {
  seq = 0;
}
