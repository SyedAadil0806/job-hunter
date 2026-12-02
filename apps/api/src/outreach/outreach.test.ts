import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillPlaceholders, fitShortNote } from './fill';

test('names and the job link are filled in after the AI answers', () => {
  const text = 'Hi [Name],\n\nI saw the role ([Job link]) — would you refer me?\n\nThanks,\n[My name]';
  assert.equal(
    fillPlaceholders(text, { name: 'Sara', myName: 'Aadil Ahmed', jobLink: 'https://x.co/j/1' }),
    'Hi Sara,\n\nI saw the role (https://x.co/j/1) - would you refer me?\n\nThanks,\nAadil Ahmed',
  );
});

test('a cold note keeps [Name] for you to fill in', () => {
  assert.equal(fillPlaceholders('Hi [first name], [Your Name]', { myName: 'Aadil' }), 'Hi [Name], Aadil');
});

test('short notes fit LinkedIn\'s 300 characters, cut at a sentence or a word', () => {
  const ok = 'Hi Sara, quick question about Acme.';
  assert.equal(fitShortNote(ok), ok);
  const long = `${'A'.repeat(200)}. ${'Second sentence goes on and on '.repeat(5)}`;
  assert.equal(fitShortNote(long), `${'A'.repeat(200)}.`);
  const noStop = 'word '.repeat(80);
  const cut = fitShortNote(noStop);
  assert.ok(cut.length <= 301 && cut.endsWith('…') && !cut.includes('wor…'));
});
