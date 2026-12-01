import assert from 'node:assert/strict';
import { test } from 'node:test';
import { urlKey } from './url-key';

test('tracking codes, case, http, fragments and trailing slashes do not change the key', () => {
  const key = 'https://boards.example.com/acme/jobs/123';
  assert.equal(urlKey('https://boards.example.com/acme/jobs/123'), key);
  assert.equal(urlKey('http://Boards.Example.com/acme/jobs/123/#apply'), key);
  assert.equal(urlKey('https://boards.example.com/acme/jobs/123?utm_source=google_jobs_apply&utm_medium=organic'), key);
  assert.equal(urlKey('https://boards.example.com/acme/jobs/123?gh_src=abc&fbclid=x'), key);
});

test('other parameters stay, in a fixed order', () => {
  assert.equal(urlKey('https://acme.com/careers?gh_jid=9&b=2'), 'https://acme.com/careers?b=2&gh_jid=9');
  assert.equal(urlKey('https://acme.com/careers?b=2&gh_jid=9'), 'https://acme.com/careers?b=2&gh_jid=9');
  assert.notEqual(urlKey('https://acme.com/careers?gh_jid=9'), urlKey('https://acme.com/careers?gh_jid=10'));
});

test('LinkedIn links reduce to the job id', () => {
  const key = 'https://linkedin.com/jobs/view/4012345678';
  assert.equal(urlKey('https://ae.linkedin.com/jobs/view/react-developer-at-acme-4012345678?refId=x&trk=y'), key);
  assert.equal(urlKey('https://www.linkedin.com/jobs/view/4012345678/'), key);
});

test('links that point to many jobs or are not web links give no key', () => {
  for (const raw of ['https://acme.com', 'https://acme.com/careers/', 'https://acme.com/jobs?utm_source=x', 'mailto:hr@acme.com', 'not a url', '', null]) {
    assert.equal(urlKey(raw), null, String(raw));
  }
});
