import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { cvBlocks, cvPlainText } from './cv.layout';
import { CvSchema } from './cv.schema';

test('the example CV in the repo is valid', () => {
  const example = JSON.parse(readFileSync(resolve(__dirname, '../../../../cv/base-cv.example.json'), 'utf8'));
  assert.equal(CvSchema.safeParse(example).success, true);
});

test('entries read "Title, details | dates" on one line', () => {
  const cv = CvSchema.parse({
    name: 'A',
    title: 'Developer',
    contact: { email: 'a@example.com' },
    summary: 'Summary',
    skills: {},
    experience: [{ role: 'Freelance Developer', location: 'UAE', start: '2026', end: 'Present', bullets: ['Built it.'] }],
    projects: [{ name: 'Homelab', subtitle: 'Own Project', stack: ['Docker'], start: 'Nov 2026', end: 'Present', bullets: ['Built it.'] }],
  });
  const text = cvPlainText(cv);
  assert.match(text, /^Freelance Developer, UAE \| 2026 - Present$/m);
  assert.match(text, /^Homelab, Own Project, Docker \| Nov 2026 - Present$/m);
});

test('projects are listed under their own sections, certifications and interests together', () => {
  const p = (section: string, name: string) => ({ section, name, bullets: ['Did it.'] });
  const cv = CvSchema.parse({
    name: 'A',
    title: 'Developer',
    contact: { email: 'a@example.com' },
    summary: 'Summary',
    skills: { Languages: ['SQL'] },
    experience: [],
    projects: [p('Automation Projects', 'One'), p('Homelab Projects', 'Two'), p('Automation Projects', 'Three')],
    certifications: ['AWS Certified Developer'],
    interests: ['Photography'],
  });
  const headings = cvBlocks(cv).filter((b) => b.kind === 'heading').map((b) => ('text' in b ? b.text : ''));
  assert.deepEqual(headings, ['Professional Summary', 'Technical Skills', 'Automation Projects', 'Homelab Projects', 'Certifications and Interests']);
  assert.match(cvPlainText(cv), /AUTOMATION PROJECTS\nOne[\s\S]*Three[\s\S]*HOMELAB PROJECTS\nTwo/);
  assert.match(cvPlainText(cv), /- AWS Certified Developer\n- Photography/);
});
