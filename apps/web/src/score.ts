/** Same bands as apps/api/src/ai/score-bands.ts (from career-ops). Keep the two in step. */
export const BANDS = [
  { id: 'strong_apply', label: 'Strong apply', min: 4.5 },
  { id: 'apply', label: 'Apply', min: 4.0 },
  { id: 'maybe', label: 'Maybe', min: 3.0 },
  { id: 'skip', label: 'Skip', min: 1 },
] as const;

export const MAYBE_MIN = 3.0;

export function bandFor(score: number | null, hardStop = false) {
  if (score === null) return null;
  if (hardStop) return BANDS[3];
  return BANDS.find((b) => score >= b.min) ?? BANDS[3];
}

export const FACTOR_LABELS: Record<string, string> = {
  cvMatch: 'CV match',
  roleFit: 'Role fit',
  pay: 'Pay',
  growth: 'Learning & stability',
  redFlags: 'Red flags (5 = none)',
};
