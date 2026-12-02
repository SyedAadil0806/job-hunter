import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { cvBlocks } from './cv.layout';
import { CvSchema } from './cv.schema';

test('the example CV in the repo is valid', () => {
  const example = JSON.parse(readFileSync(resolve(__dirname, '../../../../cv/base-cv.example.json'), 'utf8'));
  assert.equal(CvSchema.safeParse(example).success, true);
});

test('project dates, when given, show after the technologies', () => {
  const cv = CvSchema.parse({
    name: 'A',
    title: 'Developer',
    contact: { email: 'a@example.com' },
    summary: 'Summary',
    skills: {},
    experience: [],
    projects: [{ name: 'Homelab', stack: ['Docker'], start: 'Nov 2026', end: 'Present', bullets: ['Built it.'] }],
  });
  const entry = cvBlocks(cv).find((b) => b.kind === 'entry');
  assert.equal(entry && 'meta' in entry ? entry.meta : '', 'Technologies: Docker | Nov 2026 - Present');
});
