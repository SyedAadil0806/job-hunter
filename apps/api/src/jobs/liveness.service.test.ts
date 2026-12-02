import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageReason, classifyPage } from './liveness.service';

const url = 'https://jobs.example.com/123';
const longText = 'We are hiring a React developer to build great products with our team. '.repeat(10);
const page = (body: string) => `<html><body><p>${body}</p></body></html>`;

test('a missing page means the job is closed', () => {
  assert.equal(classifyPage(404, url, ''), 'closed');
  assert.equal(classifyPage(410, url, ''), 'closed');
});

test('a blocked or failing page is unknown, never closed', () => {
  for (const status of [403, 429, 500, 503, 999]) assert.equal(classifyPage(status, url, page('Error')), 'unknown');
  assert.equal(classifyPage(200, url, page(`Just a moment... ${longText}`)), 'unknown');
});

test('clear wording on the page means closed', () => {
  for (const text of [
    'Unfortunately, this job is no longer available.',
    'This job posting has expired and is no longer accepting applications.',
    'This job post is closed and the position is probably filled.',
    'This position has been filled.',
    'Diese Stelle ist nicht mehr verfügbar.',
  ]) {
    assert.equal(classifyPage(200, url, page(`${text} ${longText}`)), 'closed', text);
  }
});

test('Greenhouse redirect for a closed job means closed', () => {
  assert.equal(classifyPage(200, 'https://boards.greenhouse.io/acme?error=true', page(longText)), 'closed');
});

test('closed wording inside a script is ignored', () => {
  const html = `<script>if (text.includes("This position is no longer active")) hide();</script>${page(longText)}`;
  assert.equal(classifyPage(200, url, `${html}<a>Apply</a>`), 'open');
});

test('a very short page built by JavaScript is unknown', () => {
  assert.equal(classifyPage(200, url, '<div id="root"></div>'), 'unknown');
});

test('a job page with an Apply button is open', () => {
  assert.equal(classifyPage(200, url, `${page(longText)}<a href="/apply">Apply now</a>`), 'open');
  assert.equal(classifyPage(200, url, `${page(longText)}<button>Easy Apply</button>`), 'open');
  assert.equal(classifyPage(200, url, `${page(longText)}<input type="submit" value="Submit application">`), 'open');
});

test('a long page with no Apply button is unknown, not open', () => {
  assert.equal(classifyPage(200, url, page(longText)), 'unknown');
});

test('curly quotes and new career-ops wording are read as closed', () => {
  for (const text of [
    'You can’t view this job because it’s not available at this time.',
    'Sorry, this job was removed at 08:47 p.m.',
    'This role is closed.',
    'The job you are looking for may have closed.',
    'Applications closed on 15 November 2026.',
  ]) {
    assert.equal(classifyPage(200, url, `${page(`${text} ${longText}`)}<a>Apply</a>`), 'closed', text);
  }
});

test('describing how a job will close is not a closure', () => {
  for (const text of [
    'Applications are accepted until the position has been filled.',
    'We will contact shortlisted candidates once applications have closed.',
    'Applications will be closed on 30 December.',
    'This role is closed-loop control of our platform.',
  ]) {
    assert.equal(classifyPage(200, url, `${page(`${text} ${longText}`)}<a>Apply</a>`), 'open', text);
  }
});

test('"job expired" only counts when there is no Apply button', () => {
  assert.equal(classifyPage(200, url, page(`Job expired ${longText}`)), 'closed');
  assert.equal(classifyPage(200, url, `${page(`Similar jobs: Job expired ${longText}`)}<a>Apply</a>`), 'open');
});

test('a job link that lands on a page without its job id is unknown', () => {
  const html = `${page(longText)}<a>Apply</a>`;
  assert.equal(classifyPage(200, 'https://jobs.example.com/search', html, 'https://jobs.example.com/job/123456'), 'unknown');
  assert.equal(classifyPage(200, 'https://jobs.example.com/job/123456?x=1', html, 'https://jobs.example.com/job/123456'), 'open');
});

test('a dead link that lands on a search page is closed', () => {
  assert.equal(classifyPage(200, url, page(`245 jobs found ${longText}`)), 'closed');
});

test('jobs with a date must be at most 7 days old; undated ones are kept 30 days after we find them', () => {
  const now = Date.UTC(2026, 10, 13);
  const daysAgo = (d: number) => new Date(now - d * 8.64e7);
  const limits = { maxJobAgeDays: 7, maxUndatedAgeDays: 30 };
  assert.equal(ageReason({ postedAt: daysAgo(6), createdAt: daysAgo(1) }, limits, now), null);
  assert.match(ageReason({ postedAt: daysAgo(8), createdAt: daysAgo(1) }, limits, now)!, /posted more than 7 days/);
  assert.equal(ageReason({ postedAt: null, createdAt: daysAgo(20) }, limits, now), null);
  assert.match(ageReason({ postedAt: null, createdAt: daysAgo(31) }, limits, now)!, /no posting date/);
});
