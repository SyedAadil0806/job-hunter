import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hiringSignals } from './signals';

const job = (title: string, description = '') => ({ title, description });

test('urgent hiring is spotted in the title or the description', () => {
  assert.deepEqual(hiringSignals(job('URGENT HIRING: React Developer')), ['urgent']);
  assert.deepEqual(hiringSignals(job('Web Developer', 'Immediate joiners preferred.')), ['urgent']);
  assert.deepEqual(hiringSignals(job('Web Developer', 'We need someone to start ASAP.')), ['urgent']);
});

test('startups are spotted', () => {
  assert.deepEqual(hiringSignals(job('Full Stack Developer', 'We are an early-stage startup in Dubai.')), ['startup']);
  assert.deepEqual(hiringSignals(job('Founding Engineer', 'Series A fintech, urgently hiring')), ['urgent', 'startup']);
});

test('ordinary posts get no tags', () => {
  assert.deepEqual(hiringSignals(job('Frontend Developer', 'Join our team at a large bank. Start date: January.')), []);
});
