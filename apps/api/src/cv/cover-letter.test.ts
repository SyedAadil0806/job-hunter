import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assembleCoverLetter, checkedSentence, cvEntries } from './cover-letter';
import { CvSchema } from './cv.schema';

const cv = CvSchema.parse({
  name: 'Test Person',
  title: 'Full Stack Developer',
  contact: { email: 't@example.com', location: 'Sharjah, UAE' },
  summary: 'Full Stack Developer with 18 months of experience. Builds things.',
  skills: { Backend: ['NestJS'] },
  experience: [{ role: 'Web Developer', company: 'GenPhics', start: 'Jan 2025', end: 'Jun 2026', bullets: ['Developed client websites over 18 months.', 'Turned requirements into pages.'] }],
  projects: [
    { name: 'Expense Claim Router', stack: ['n8n', 'Webhooks'], bullets: ['Automated claim checks and approval routing at an AED 500 limit.', 'Added error handling.'] },
    { name: 'UAE Peppol TIN Tracker', bullets: ['Building a data extract of Peppol TINs.', 'Creating a daily tracker.'] },
  ],
});
const job = 'Solutions Engineer. Lead technical discovery for enterprise customers. Build demos with n8n and Kubernetes.';

test('a sentence the CV entry backs is kept', () => {
  const [, router] = cvEntries(cv);
  assert.equal(checkedSentence('I automated claim checks and approval routing in n8n', router, job), 'I automated claim checks and approval routing in n8n.');
});

test('a sentence with new numbers, tools or job work is replaced by the real bullet', () => {
  const [, router, peppol] = cvEntries(cv);
  const real = 'Expense Claim Router: Automated claim checks and approval routing at an AED 500 limit.';
  assert.equal(checkedSentence('I automated 300 claims a day', router, job), real);
  assert.equal(checkedSentence('I ran technical discovery for enterprise customers', router, job), real);
  assert.equal(checkedSentence('I built the Peppol tracker with n8n and Kubernetes', peppol, job), 'UAE Peppol TIN Tracker: Building a data extract of Peppol TINs.');
  assert.equal(checkedSentence('I am passionate about automating claim checks', router, job), real);
});

test('the letter has a fixed opening and closing, and only real CV entries', () => {
  const letter = assembleCoverLetter({
    cv,
    jobTitle: 'Solutions Engineer',
    company: 'n8n',
    jobText: job,
    parts: {
      companyLine: 'n8n builds a workflow automation platform for technical teams.',
      points: [
        { entry: 'Expense Claim Router', need: 'workflow automation', sentence: 'I automated claim checks and approval routing in n8n' },
        { entry: 'Made Up Project', need: 'Kubernetes', sentence: 'I ran Kubernetes clusters' },
      ],
    },
  });
  assert.match(letter, /^Dear Hiring Team,\n\nI'd like to apply for the Solutions Engineer role at n8n\. n8n builds a workflow automation platform/);
  assert.match(letter, /I'm a Full Stack Developer with 18 months of experience\. I'm based in Sharjah, UAE\./);
  assert.match(letter, /- Workflow automation: I automated claim checks and approval routing in n8n\./);
  // The made-up entry is skipped; the first real entry fills in.
  assert.match(letter, /- Web Developer at GenPhics: Developed client websites over 18 months\./);
  assert.doesNotMatch(letter, /Kubernetes|Made Up/);
  assert.match(letter, /Kind regards,\nTest Person$/);
});
