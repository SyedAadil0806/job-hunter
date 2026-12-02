import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterReminder, daysSince, firstFollowUp, nudgeText } from './follow-up.rules';

const now = new Date('2026-12-02T08:00:00Z');
const days = (d: Date) => Math.round((d.getTime() - now.getTime()) / 8.64e7);

test('first reminders: 5 days after a message, 10 after applying', () => {
  assert.equal(days(firstFollowUp('message', now)), 5);
  assert.equal(days(firstFollowUp('application', now)), 10);
});

test('two reminders at most, then they stop', () => {
  const first = afterReminder('message', 0, now);
  assert.deepEqual({ ...first, followUpAt: days(first.followUpAt!) }, { remindedCount: 1, followUpAt: 4, last: false });
  assert.deepEqual(afterReminder('message', 1, now), { remindedCount: 2, followUpAt: null, last: true });
  const app = afterReminder('application', 0, now);
  assert.equal(days(app.followUpAt!), 7);
  assert.equal(afterReminder('application', 1, now).followUpAt, null);
});

test('days since, and a nudge written without the AI', () => {
  assert.equal(daysSince(new Date('2026-11-25T08:00:00Z'), now), 7);
  assert.equal(daysSince(now, now), 1);
  assert.match(nudgeText('Sara'), /^Hi Sara, just bringing this back/);
  assert.match(nudgeText(undefined), /^Hi \[Name\],/);
});
