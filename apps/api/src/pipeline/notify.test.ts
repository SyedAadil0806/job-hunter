import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDigest } from './notify';

const job = { title: 'React Developer', company: 'Acme', location: 'Dubai', score: 4.4 };

const base = { newJobs: 0, newlyReady: [], errors: [], tailorRan: true };

test('reports a run that found jobs but made no CVs', () => {
  assert.equal(buildDigest({ ...base, newJobs: 45 }), '✅ Run finished: 45 new jobs, none good enough for a CV');
  assert.equal(buildDigest({ ...base, newJobs: 1 }), '✅ Run finished: 1 new job, none good enough for a CV');
});

test('reports a run that found nothing new', () => {
  assert.equal(buildDigest(base), '✅ Run finished: no new jobs');
});

test('does not say "none good enough" when the CV step had problems or was skipped', () => {
  const failed = buildDigest({ ...base, newJobs: 45, errors: ['tailor 1: failed'] });
  assert.match(failed, /45 new jobs, no new CVs/);
  assert.doesNotMatch(failed, /none good enough/);
  assert.equal(buildDigest({ ...base, newJobs: 45, tailorRan: false }), '✅ Run finished: 45 new jobs, no new CVs');
});

test('lists new jobs and links to the dashboard', () => {
  const text = buildDigest({ ...base, newJobs: 9, newlyReady: [job], dashboardUrl: 'https://x.vercel.app' });
  assert.match(text, /1 new job ready/);
  assert.doesNotMatch(text, /Run finished/);
  assert.match(text, /4\.4\/5 – React Developer @ Acme, Dubai/);
  assert.match(text, /href="https:\/\/x\.vercel\.app"/);
});

test('escapes characters Telegram would treat as HTML', () => {
  const text = buildDigest({ ...base, newlyReady: [{ ...job, company: 'R&D <Labs>' }] });
  assert.match(text, /R&amp;D &lt;Labs&gt;/);
});

test('reports quota and other problems without showing their raw text', () => {
  const text = buildDigest({ ...base, errors: ['tailor 1: Gemini free quota reached: secret detail', 'jooble: HTTP 403'] });
  assert.match(text, /free limit ran out/);
  assert.match(text, /1 problem in this run/);
  assert.doesNotMatch(text, /secret detail|jooble/);
});

test('shortens a very long list', () => {
  const text = buildDigest({ ...base, newlyReady: Array.from({ length: 20 }, () => job) });
  assert.match(text, /20 new jobs ready/);
  assert.match(text, /and 5 more/);
});

test('each job links to its application page and to its CV in the dashboard', () => {
  const text = buildDigest({
    ...base,
    newlyReady: [{ ...job, id: 'abc', url: 'https://jobs.example.com/apply?id=1&src=g' }],
    dashboardUrl: 'https://x.vercel.app/',
  });
  assert.match(text, /<a href="https:\/\/jobs\.example\.com\/apply\?id=1&amp;src=g">React Developer<\/a>/);
  assert.match(text, /<a href="https:\/\/x\.vercel\.app\/\?job=abc">CV &amp; letter<\/a>/);
});

test('stays under Telegram\'s length limit when links are long', () => {
  const longJob = { ...job, id: 'x'.repeat(25), url: `https://example.com/${'a'.repeat(400)}` };
  const text = buildDigest({ ...base, newlyReady: Array.from({ length: 15 }, () => longJob), dashboardUrl: 'https://x.vercel.app' });
  assert.ok(text.length < 4096, String(text.length));
  assert.match(text, /more in the dashboard/);
});

test('a job where you know someone says so', () => {
  const text = buildDigest({ ...base, newlyReady: [{ ...job, knows: 'Sara Ahmed and 1 more' }] });
  assert.match(text, /React Developer @ Acme, Dubai · 👥 You know Sara Ahmed and 1 more/);
});

test('follow-ups are listed with a link, and the last one says so', () => {
  const text = buildDigest({
    ...base,
    dashboardUrl: 'https://x.vercel.app',
    followUps: [
      { kind: 'message', jobId: 'j1', label: 'Sara Ahmed (Acme)', days: 5, last: false },
      { kind: 'application', jobId: 'j2', label: 'React Dev @ Beta', days: 17, last: true },
    ],
  });
  assert.match(text, /⏰ <b>2 follow-ups<\/b>/);
  assert.match(text, /• No reply from Sara Ahmed \(Acme\) after 5 days\. Send a short nudge\. · <a href="https:\/\/x\.vercel\.app\/\?job=j1">Open<\/a>/);
  assert.match(text, /Applied to React Dev @ Beta 17 days ago, no news\. If still nothing, mark it Ghosted\. \(last reminder\)/);
});

test('ntfy: one message per ready job with Apply and CV buttons, then a plain summary', async () => {
  const { ntfyMessages } = await import('./notify');
  const msgs = ntfyMessages({
    newJobs: 3,
    newlyReady: [{ id: 'j1', title: 'Full Stack Developer', company: 'Careem', location: 'Dubai', score: 4.2, url: 'https://jobs.example/1' }],
    errors: [],
    tailorRan: true,
    dashboardUrl: 'http://dash.local/',
  });
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].title, '4.2/5 · Full Stack Developer');
  assert.deepEqual(msgs[0].actions, [
    { label: 'Apply', url: 'https://jobs.example/1' },
    { label: 'CV & letter', url: 'http://dash.local/?job=j1' },
  ]);
  assert.doesNotMatch(msgs[1].message, /<|&amp;|Careem/);
  assert.match(msgs[1].message, /1 new job ready/);
});
