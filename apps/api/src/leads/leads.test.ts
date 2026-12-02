import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDigest } from '../pipeline/notify';
import { numberedResults } from '../sources/searxng.client';
import { keepLead, LeadsSchema } from './lead-extract';

const item = (over: object = {}) => ({
  index: 0,
  company: 'Acme Pay',
  amount: '$5M',
  round: 'Seed',
  sector: 'fintech',
  location: 'Dubai, UAE',
  summary: 'Builds a payments app for small shops.',
  isUae: true,
  buildsSoftware: true,
  ...over,
});

test('only UAE software startups that point at a real search result are kept', () => {
  assert.equal(keepLead(item(), 3), true);
  assert.equal(keepLead(item({ isUae: false }), 3), false);
  assert.equal(keepLead(item({ buildsSoftware: false }), 3), false);
  assert.equal(keepLead(item({ index: 3 }), 3), false); // the AI named a result that doesn't exist
});

test('the AI reply is checked, and unknown amounts stay null', () => {
  assert.equal(LeadsSchema.safeParse({ leads: [item({ amount: null, round: null })] }).success, true);
  assert.equal(LeadsSchema.safeParse({ leads: [item({ amount: undefined })] }).success, false);
});

test('search results are numbered for the AI, with short snippets', () => {
  const text = numberedResults([{ title: 'Acme raises $5M', content: 'x'.repeat(1000) }, { title: 'Other' }]);
  assert.match(text, /^\[0\] Acme raises \$5M\nx{400}\n\n\[1\] Other\n$/);
});

test('Telegram lists new startup leads with a link to the Leads tab', () => {
  const text = buildDigest({
    newJobs: 0,
    newlyReady: [],
    errors: [],
    tailorRan: true,
    dashboardUrl: 'https://x.vercel.app/',
    newLeads: [
      { company: 'Acme Pay', amount: '$5M', round: 'Seed', sector: 'fintech' },
      { company: 'Beta', amount: null, round: null, sector: null },
    ],
  });
  assert.match(text, /🚀 <b>2 UAE startups just raised money<\/b>/);
  assert.match(text, /• Acme Pay \(raised \$5M Seed, fintech\)\n• Beta\n/);
  assert.match(text, /<a href="https:\/\/x\.vercel\.app\/\?tab=leads">See leads and draft a note<\/a>/);
});
