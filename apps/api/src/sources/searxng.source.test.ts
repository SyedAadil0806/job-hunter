import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { SearchConfig } from '../config/search-config.schema';
import { isJobPostLink, parseJobPosting } from './job-posting';
import { SearxngSource } from './searxng.source';

const realFetch = globalThis.fetch;
const envBackup = { ...process.env };
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...envBackup };
});

const ld = (obj: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(obj)}</script></head><body>x</body></html>`;
const posting = (over: object = {}) => ({
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Junior React Developer',
  hiringOrganization: { '@type': 'Organization', name: 'Acme Labs' },
  jobLocation: { '@type': 'Place', address: { addressLocality: 'Dubai', addressCountry: 'AE' } },
  description: '&lt;p&gt;Build &lt;b&gt;React&lt;/b&gt; apps.&lt;/p&gt;',
  datePosted: '2026-11-28',
  employmentType: 'FULL_TIME',
  ...over,
});
const now = new Date('2026-12-02T00:00:00Z');

test('reads a JobPosting, including encoded HTML and a country code', () => {
  const job = parseJobPosting(ld(posting({ baseSalary: { currency: 'AED', value: { minValue: 6000, maxValue: 9000, unitText: 'MONTH' } } })), now)!;
  assert.equal(job.title, 'Junior React Developer');
  assert.equal(job.company, 'Acme Labs');
  assert.equal(job.location, 'Dubai, United Arab Emirates');
  assert.equal(job.isRemote, false);
  assert.match(job.description, /Build\s+React\s+apps\./);
  assert.equal(job.salary, 'AED 6000 - 9000 per month');
  assert.equal(job.postedAt?.toISOString().slice(0, 10), '2026-11-28');
  assert.deepEqual(job.tags, ['FULL_TIME']);
});

test('finds a JobPosting inside @graph and reads remote jobs', () => {
  const html = ld({ '@graph': [{ '@type': 'WebPage' }, posting({ jobLocation: undefined, jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { '@type': 'Country', name: 'AE' } })] });
  const job = parseJobPosting(html, now)!;
  assert.equal(job.isRemote, true);
  assert.equal(job.location, 'Remote (United Arab Emirates)');
});

test('skips pages with no posting, no company, or a past closing date', () => {
  assert.equal(parseJobPosting('<html><body>Careers</body></html>', now), null);
  assert.equal(parseJobPosting(ld(posting({ hiringOrganization: undefined })), now), null);
  assert.equal(parseJobPosting(ld(posting({ validThrough: '2026-11-01' })), now), null);
  assert.equal(parseJobPosting('<script type="application/ld+json">{broken</script>', now), null);
});

test('only single job posts on allowed sites are read', () => {
  for (const url of [
    'https://jobs.lever.co/acme/1b2c3d4e-5f60-4718-9a0b-1c2d3e4f5a6b',
    'https://boards.greenhouse.io/acme/jobs/4567890',
    'https://jobs.ashbyhq.com/acme/0f1e2d3c-4b5a-4968-8776-655443322110',
    'https://apply.workable.com/acme/j/AB12CD34EF',
    'https://acme.ae/careers/junior-react-developer-123',
  ]) {
    assert.equal(isJobPostLink(url), true, url);
  }
  for (const url of [
    'http:///go/v1/abc',
    'https://ae.indeed.com/q-junior-react-developer-jobs.html',
    'https://www.linkedin.com/jobs/view/4012345678',
    'https://wellfound.com/jobs/123-react-developer',
    'https://jobs.lever.co/acme',
    'https://acme.ae/careers',
    'not a url',
  ]) {
    assert.equal(isJobPostLink(url), false, url);
  }
});

test('searches SearXNG, reads matching job pages once, and skips the rest', async () => {
  process.env.SEARXNG_URL = 'http://100.64.0.1:8888/';
  process.env.SEARXNG_MAX_SEARCHES_PER_RUN = '1';
  const lever = 'https://jobs.lever.co/acme/1b2c3d4e-5f60-4718-9a0b-1c2d3e4f5a6b';
  const requested: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    requested.push(url);
    if (url.includes('/search?')) {
      return Response.json({
        results: [
          { url: lever, title: 'Acme Labs - Junior React Developer' },
          { url: `${lever}?utm_source=x`, title: 'Acme Labs - Junior React Developer' },
          { url: 'https://jobs.lever.co/acme/9b2c3d4e-5f60-4718-9a0b-1c2d3e4f5a6b', title: 'Acme Labs - Senior Sales Manager' },
          { url: 'http:///go/v1/abc', title: 'React Developer' },
          { url: 'https://ae.indeed.com/q-react-jobs.html', title: 'React Developer jobs' },
        ],
      });
    }
    return new Response(ld(posting({ datePosted: new Date().toISOString() })), { status: 200 });
  }) as typeof fetch;

  const config = {
    searxngQueries: ['site:jobs.lever.co developer Dubai'],
    titleMustInclude: ['react', 'developer'],
    titleExclude: ['senior'],
  } as unknown as SearchConfig;
  const jobs = await new SearxngSource().fetchJobs(config);

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].source, 'searxng');
  assert.equal(jobs[0].url, lever);
  assert.equal(jobs[0].company, 'Acme Labs');
  assert.match(requested[0], /^http:\/\/100\.64\.0\.1:8888\/search\?q=site%3Ajobs\.lever\.co.*format=json/);
  assert.deepEqual(requested.slice(1), [lever]);
});

test('is off without SEARXNG_URL', () => {
  delete process.env.SEARXNG_URL;
  assert.equal(new SearxngSource().isEnabled(), false);
});
