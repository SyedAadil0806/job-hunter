import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillPlaceholders, fitShortNote, shortNoteOrFromMessage } from './fill';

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

test('an empty or "Hi [Name]," short note is made from the message, without the sign-off', () => {
  const message = 'Hi [Name],\n\nCongrats on the Series A. I build web apps with React and NestJS. Are you hiring junior developers?\n\nBest,\nAadil Ahmed';
  const want = 'Hi [Name], Congrats on the Series A. I build web apps with React and NestJS. Are you hiring junior developers?';
  assert.equal(shortNoteOrFromMessage('', message), want);
  assert.equal(shortNoteOrFromMessage('Hi [Name],', message), want);
  assert.equal(shortNoteOrFromMessage('Hi Sara, congrats on the round, are you hiring?', message), 'Hi Sara, congrats on the round, are you hiring?');
});
