/**
 * Signs that a company may hire a junior quickly: urgent hiring, or a small startup.
 * They become tags on the job (shown as chips) and hints for the AI score.
 */
const URGENT = /\b(urgent(ly)?( hiring| requirement| opening| need)?|hiring urgently|immediate (joiners?|joining|start|hire|hiring)|join(ing)? immediately|start immediately|asap)\b/i;
const STARTUP = /\b(start-?up|early[- ]stage|seed[- ](stage|funded|round)|series [ab]\b|pre-seed|founding (engineer|developer|team))/i;

export const URGENT_TAG = 'urgent';
export const STARTUP_TAG = 'startup';

export function hiringSignals(job: { title: string; description: string }): string[] {
  const text = `${job.title}\n${job.description}`;
  return [URGENT.test(text) && URGENT_TAG, STARTUP.test(text) && STARTUP_TAG].filter((t): t is string => Boolean(t));
}
