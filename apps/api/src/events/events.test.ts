import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDigest } from '../pipeline/notify';
import { keepEvent, parseDay } from './event-extract';

const now = new Date('2026-12-02T10:00:00Z');
const item = (over: object = {}) => ({
  index: 0,
  title: 'Dubai JS Night',
  date: '2026-12-11',
  dateText: 'Thu, 11 Dec, 7 PM',
  city: 'Dubai',
  summary: 'Talks on React and Node.',
  isSingleEvent: true,
  forDevelopers: true,
  isUae: true,
  ...over,
});

test('only one-off UAE developer events in the next 30 days are kept', () => {
  assert.equal(keepEvent(item(), 2, now), true);
  assert.equal(keepEvent(item({ date: '2026-12-02' }), 2, now), true); // today
  assert.equal(keepEvent(item({ date: '2026-11-30' }), 2, now), false); // already happened
  assert.equal(keepEvent(item({ date: '2027-02-01' }), 2, now), false); // too far away
  assert.equal(keepEvent(item({ date: null }), 2, now), true); // no clear date: kept, Telegram says to check
  assert.equal(keepEvent(item({ date: 'next Thursday' }), 2, now), false); // not a real date
  assert.equal(keepEvent(item({ isSingleEvent: false }), 2, now), false);
  assert.equal(keepEvent(item({ forDevelopers: false }), 2, now), false);
  assert.equal(keepEvent(item({ isUae: false }), 2, now), false);
  assert.equal(keepEvent(item({ index: 2 }), 2, now), false);
});

test('dates must be real YYYY-MM-DD days', () => {
  assert.equal(parseDay('2026-12-11')?.toISOString(), '2026-12-11T00:00:00.000Z');
  assert.equal(parseDay('2026-02-30'), null);
  assert.equal(parseDay('11/12/2026'), null);
  assert.equal(parseDay(null), null);
});

test('Telegram lists events with their date, or says to check it', () => {
  const text = buildDigest({
    newJobs: 0,
    newlyReady: [],
    errors: [],
    tailorRan: true,
    newEvents: [
      { title: 'Dubai JS Night', url: 'https://lu.ma/js', startsOn: new Date('2026-12-11T00:00:00Z'), dateText: 'Thu, 11 Dec, 7 PM', city: 'Dubai' },
      { title: 'AI <Builders>', url: 'https://x.ae/e', startsOn: new Date('2026-12-15T00:00:00Z'), dateText: null, city: null },
      { title: 'Hack Day', url: 'https://x.ae/h', startsOn: null, dateText: null, city: 'Abu Dhabi' },
    ],
  });
  assert.match(text, /📅 <b>Tech meetups coming up<\/b>/);
  assert.match(text, /• <a href="https:\/\/lu\.ma\/js">Dubai JS Night<\/a> · Thu, 11 Dec, 7 PM, Dubai/);
  assert.match(text, /• <a href="https:\/\/x\.ae\/e">AI &lt;Builders&gt;<\/a> · Tue 15 Dec/);
  assert.match(text, /Hack Day<\/a> · date: check the link, Abu Dhabi/);
});

test('each dropped event has a reason for the log', async () => {
  const { dropReason } = await import('./event-extract');
  assert.equal(dropReason(item(), 2, now), null);
  assert.equal(dropReason(item({ date: '2026-11-30' }), 2, now), 'already happened');
  assert.equal(dropReason(item({ date: '2027-02-01' }), 2, now), 'more than 30 days away');
  assert.equal(dropReason(item({ isUae: false }), 2, now), 'not in the UAE');
  assert.equal(dropReason(item({ date: 'soon' }), 2, now), 'unclear date');
});
