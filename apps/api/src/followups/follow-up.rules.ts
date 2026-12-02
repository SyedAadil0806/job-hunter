/**
 * When to remind you about messages and applications with no answer.
 * A polite follow-up gets many more replies, but more than two feels pushy.
 */
const DAY = 8.64e7;

export const RULES = {
  message: { firstAfterDays: 5, repeatAfterDays: 4, maxReminders: 2 },
  application: { firstAfterDays: 10, repeatAfterDays: 7, maxReminders: 2 },
} as const;

export type FollowUpKind = keyof typeof RULES;

/** The first reminder date, counted from when you sent the message or applied. */
export const firstFollowUp = (kind: FollowUpKind, from: Date) => new Date(from.getTime() + RULES[kind].firstAfterDays * DAY);

/** After a reminder reached you: the next date, or null when that was the last one. */
export function afterReminder(kind: FollowUpKind, remindedCount: number, now: Date) {
  const count = remindedCount + 1;
  const last = count >= RULES[kind].maxReminders;
  return { remindedCount: count, followUpAt: last ? null : new Date(now.getTime() + RULES[kind].repeatAfterDays * DAY), last };
}

/** Whole days since a date, at least 1. */
export const daysSince = (date: Date, now: Date) => Math.max(1, Math.floor((now.getTime() - date.getTime()) / DAY));

/** A short nudge you can copy, written without the AI. */
export function nudgeText(firstName: string | undefined) {
  const hi = firstName ? `Hi ${firstName}` : 'Hi [Name]';
  return `${hi}, just bringing this back to the top of your inbox in case it got buried. No pressure at all, and thanks either way!`;
}
