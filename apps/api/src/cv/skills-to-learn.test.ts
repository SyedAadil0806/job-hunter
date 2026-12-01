import assert from 'node:assert/strict';
import { test } from 'node:test';
import { skillsToLearn } from './skills-to-learn';

const job = (id: string) => ({ id, title: `Job ${id}`, company: 'Acme' });

test('added skills are counted across jobs, most asked first, ignoring case', () => {
  const list = skillsToLearn([
    { job: job('1'), content: { addedSkills: ['GraphQL', 'Kubernetes'] } },
    { job: job('2'), content: { addedSkills: ['graphql', 'GraphQL'] } },
    { job: job('3'), content: { summary: 'no added skills' } },
  ]);
  assert.deepEqual(
    list.map((s) => [s.skill, s.count]),
    [
      ['GraphQL', 2],
      ['Kubernetes', 1],
    ],
  );
  assert.deepEqual(list[0].jobs.map((j) => j.id), ['1', '2']);
});
