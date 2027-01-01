import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromAshby, fromGreenhouse, fromLever, remoteFromUae } from './career-boards.source';
import { openToUae } from './himalayas.source';
import { parseWwrFeed } from './weworkremotely.source';

test('Himalayas: keeps jobs open worldwide or to the UAE, drops the rest', () => {
  assert.equal(openToUae([]), true);
  assert.equal(openToUae(undefined), true);
  assert.equal(openToUae(['Germany', 'United Arab Emirates']), true);
  assert.equal(openToUae(['EMEA']), true);
  assert.equal(openToUae(['United States', 'Canada']), false);
});

const item = (title: string, region: string, country = '') => `<item>
  <title>${title}</title><region>${region}</region><country>${country}</country>
  <link>https://weworkremotely.com/remote-jobs/x-${encodeURIComponent(title)}</link>
  <pubDate>Mon, 21 Dec 2026 10:00:00 +0000</pubDate>
  <description>&lt;p&gt;Build things &amp;amp; ship&lt;/p&gt;</description>
</item>`;

test('We Work Remotely: splits company and title, keeps only regions open to the UAE', () => {
  const xml = `<rss><channel>${item('Acme: React Developer', 'Anywhere in the World')}${item('Beta: Node Engineer', 'USA Only')}${item('Gamma: Frontend Dev', 'Europe Only', '🇦🇪 United Arab Emirates')}</channel></rss>`;
  const jobs = parseWwrFeed(xml);
  assert.deepEqual(jobs.map((j) => `${j.company}|${j.title}`), ['Acme|React Developer', 'Gamma|Frontend Dev']);
  assert.equal(jobs[0].isRemote, true);
  assert.equal(jobs[0].description, 'Build things & ship');
  assert.equal(jobs[0].postedAt?.toISOString(), '2026-12-21T10:00:00.000Z');
});

test('Greenhouse: decodes the escaped HTML and uses the first published date', () => {
  const j = fromGreenhouse('careem', {
    id: 1, title: 'Software Engineer', absolute_url: 'https://boards.greenhouse.io/careem/jobs/1',
    location: { name: 'Dubai, United Arab Emirates' }, content: '&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;',
    first_published: '2026-12-01T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', company_name: 'Careem',
  });
  assert.equal(j.description, 'Hello & welcome');
  assert.equal(j.postedAt?.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(j.company, 'Careem');
  assert.equal(j.isRemote, false);
  assert.equal(j.externalId, 'greenhouse:careem:1');
});

test('Lever and Ashby: remote flags, dates and company names', () => {
  const l = fromLever('toptal', { id: 'a', text: 'Frontend Engineer', hostedUrl: 'https://jobs.lever.co/toptal/a', workplaceType: 'remote', createdAt: 1797000000000, categories: { location: 'Anywhere' } });
  assert.equal(l.isRemote, true);
  assert.equal(l.company, 'Toptal');
  assert.equal(l.postedAt?.getTime(), 1797000000000);
  const a = fromAshby('ziina', { id: 'b', title: 'Backend Engineer', jobUrl: 'https://jobs.ashbyhq.com/ziina/b', location: 'Dubai', workplaceType: 'OnSite', publishedAt: '2026-12-10T05:00:00Z' });
  assert.equal(a.isRemote, false);
  assert.equal(a.location, 'Dubai');
  assert.equal(a.company, 'Ziina');
});

test('career pages: "Remote, United Kingdom" is not open to someone in the UAE', () => {
  assert.equal(remoteFromUae('Remote'), true);
  assert.equal(remoteFromUae('Remote - EMEA'), true);
  assert.equal(remoteFromUae('Remote, Worldwide'), true);
  assert.equal(remoteFromUae('Remote, United Arab Emirates'), true);
  assert.equal(remoteFromUae('Remote, United Kingdom'), false);
  assert.equal(remoteFromUae('Dubai'), false);
});
