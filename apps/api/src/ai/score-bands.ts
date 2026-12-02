/**
 * The one score-to-action table. Scores are 1-5, decided by the AI as one
 * overall judgment (not a formula). Bands and cut-offs follow career-ops
 * (lib/score-action.mjs, https://github.com/career-ops-hq/career-ops).
 * MIT License, Copyright (c) 2026 Santiago Fernández de Valderrama. See THIRD_PARTY_NOTICES.md.
 */
export const SCORE_MIN = 1;
export const SCORE_MAX = 5;

export type BandId = 'strong_apply' | 'apply' | 'maybe' | 'skip';
export type Decision = 'Apply' | 'Consider' | 'Skip';

export const SCORE_BANDS: readonly { id: BandId; label: string; min: number; decision: Decision }[] = [
  { id: 'strong_apply', label: 'Strong apply', min: 4.5, decision: 'Apply' },
  { id: 'apply', label: 'Apply', min: 4.0, decision: 'Apply' },
  { id: 'maybe', label: 'Maybe', min: 3.0, decision: 'Consider' },
  { id: 'skip', label: 'Skip', min: SCORE_MIN, decision: 'Skip' },
];

/** Floor of the Apply band. Jobs at or above it get a tailored CV. */
export const APPLY_MIN = 4.0;
/** Floor of the Maybe band. Jobs below it are hidden by default. */
export const MAYBE_MIN = 3.0;

export function bandFor(score: number | null | undefined) {
  if (score === null || score === undefined || !Number.isFinite(score)) return null;
  return SCORE_BANDS.find((b) => score >= b.min) ?? SCORE_BANDS[SCORE_BANDS.length - 1];
}

/** A hard stop (a deal-breaker) forces Skip without changing the number. */
export function decisionFor(score: number | null | undefined, hardStop = false): Decision | null {
  const band = bandFor(score);
  if (!band) return null;
  return hardStop ? 'Skip' : band.decision;
}

/** Old scores were 0-100. 70 -> 3.8, 85 -> 4.4, 100 -> 5. */
export const fromPercent = (score: number) => Math.round((1 + (Math.max(0, Math.min(100, score)) / 100) * 4) * 10) / 10;
