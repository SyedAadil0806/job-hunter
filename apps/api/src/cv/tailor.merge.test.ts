import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cv, CvSchema } from './cv.schema';
import { renderCvPdf } from './pdf.renderer';
import { keywordCoverage } from './ats';
import { atsText, cvPlainText } from './cv.layout';
import { renderCvDocx } from './docx.renderer';
import { mergeTailored, Tailored } from './tailor.merge';

const base: Cv = CvSchema.parse({
  name: 'Test Person',
  title: 'Full Stack Developer',
  titleOptions: ['Automation Developer'],
  contact: { email: 't@example.com', location: 'Sharjah, UAE' },
  summary: 'Original summary.',
  skills: { Frontend: ['React', 'Next.js'], Backend: ['NestJS', 'PostgreSQL'] },
  experience: [
    { role: 'Web Developer', company: 'Co', start: 'Jan 2025', end: 'Jun 2026', bullets: ['Built 12 client sites', 'Cut load time by 40%'] },
  ],
  projects: [
    { name: 'A', stack: ['React'], bullets: ['Did A'] },
    { name: 'B', stack: ['NestJS'], bullets: ['Did B'] },
  ],
  education: [],
  certifications: [],
});

const tailored: Tailored = {
  headline: '',
  titleIndex: 1,
  summary: 'Backend-focused developer who builds NestJS APIs on PostgreSQL.',
  skillCategoryOrder: ['Backend', 'Frontend', 'Made Up Category'],
  skillOrder: [
    { category: 'Backend', skills: ['PostgreSQL', 'Kubernetes'] },
    { category: 'Frontend', skills: ['Next.js'] },
  ],
  addedSkills: [
    { category: 'backend', skills: ['Kubernetes', 'PostgreSQL'] },
    { category: 'Cloud', skills: ['AWS', 'Docker'] },
  ],
  experience: [{ index: 0, bullets: ['Delivered 12 client websites', 'Improved load time by 70%'] }],
  projectOrder: [1, 0, 9],
  projects: [{ index: 1, bullets: ['Built B with NestJS'] }],
  coverLetter: 'Dear team, this is a cover letter long enough to pass validation. Thanks, Test',
  keywordsUsed: [],
};

test('reorders skills and adds the ones the job asks for', () => {
  const cv = mergeTailored(base, tailored);
  // Made-up category names ("Cloud") become one "Additional Skills" row.
  assert.deepEqual(Object.keys(cv.skills), ['Backend', 'Additional Skills', 'Frontend']);
  assert.deepEqual(cv.skills.Backend, ['Kubernetes', 'PostgreSQL', 'NestJS']);
  assert.deepEqual(cv.skills['Additional Skills'], ['AWS', 'Docker']);
  assert.deepEqual(cv.addedSkills, ['Kubernetes', 'AWS', 'Docker']);
});

test('rejects bullets with made-up numbers, keeps honest rewrites', () => {
  const cv = mergeTailored(base, tailored);
  assert.equal(cv.experience[0].bullets[0], 'Delivered 12 client websites');
  assert.equal(cv.experience[0].bullets[1], 'Cut load time by 40%');
});

test('reorders projects and ignores bad indexes', () => {
  const cv = mergeTailored(base, tailored);
  assert.deepEqual(cv.projects.map((p) => p.name), ['B', 'A']);
  assert.equal(cv.projects[0].bullets[0], 'Built B with NestJS');
});

test('uses the job title as headline, or an approved title as backup', () => {
  assert.equal(mergeTailored(base, { ...tailored, headline: 'Junior React Developer' }).title, 'Junior React Developer');
  assert.equal(mergeTailored(base, tailored).title, 'Automation Developer');
  assert.equal(mergeTailored(base, { ...tailored, titleIndex: 7 }).title, 'Full Stack Developer');
});

test('keeps the original bullet if a rewrite drops its number', () => {
  const cv = mergeTailored(base, { ...tailored, experience: [{ index: 0, bullets: ['Delivered client websites', 'Cut load time by 40%'] }] });
  assert.equal(cv.experience[0].bullets[0], 'Built 12 client sites');
});

test('rejects a summary with made-up numbers', () => {
  const cv = mergeTailored(base, { ...tailored, summary: 'Developer with 5 years of NestJS experience building APIs.' });
  assert.equal(cv.summary, 'Original summary.');
  const ok = mergeTailored(base, { ...tailored, summary: 'Developer who delivered 12 client sites and cut load time 40%.' });
  assert.match(ok.summary, /12 client sites/);
});

test('renders a real PDF', async () => {
  const pdf = await renderCvPdf(mergeTailored(base, tailored));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 1500);
});

test('plain text reads in order: title, then company and dates, then bullets', () => {
  const text = cvPlainText(base);
  const order = ['Test Person', 'PROFESSIONAL SUMMARY', 'SKILLS', 'WORK EXPERIENCE', 'Web Developer', 'Co | Jan 2025 - Jun 2026', '- Built 12'];
  let at = -1;
  for (const part of order) {
    const i = text.indexOf(part);
    assert.ok(i > at, `"${part}" is out of order`);
    at = i;
  }
});

test('ATS text uses plain characters', () => {
  assert.equal(atsText('Developer (React · Next.js) — 0–100 “fast” → done 🚀'), 'Developer (React, Next.js) - 0-100 "fast" to done');
  assert.equal(atsText('Café'), 'Café');
});

test('keyword coverage matches common spellings', () => {
  const cv = mergeTailored(base, tailored);
  const c = keywordCoverage(cv, ['ReactJS', 'Node.js', 'nextjs', 'PostgreSQL', 'GraphQL']);
  assert.deepEqual(c.found, ['ReactJS', 'nextjs', 'PostgreSQL']);
  assert.deepEqual(c.missing, ['Node.js', 'GraphQL']);
  assert.equal(c.percent, 60);
});

test('renders a real Word file', async () => {
  const docx = await renderCvDocx(mergeTailored(base, tailored));
  assert.equal(docx.subarray(0, 2).toString(), 'PK');
  assert.ok(docx.length > 3000);
});

test('projects are reordered only inside their own section, and bullet counts never change', () => {
  const cv = CvSchema.parse({
    ...base,
    projects: [
      { section: 'Automation Projects', name: 'A1', bullets: ['One', 'Two'] },
      { section: 'Automation Projects', name: 'A2', bullets: ['One', 'Two'] },
      { section: 'Homelab Projects', name: 'H1', bullets: ['One', 'Two'] },
    ],
  });
  const out = mergeTailored(cv, {
    ...tailored,
    projectOrder: [2, 1, 0],
    // Three bullets for a two-bullet entry: the original two are kept.
    projects: [{ index: 1, bullets: ['x', 'y', 'z'] }, { index: 0, bullets: ['Reworded one', 'Reworded two'] }],
  });
  assert.deepEqual(out.projects.map((p) => p.name), ['A2', 'A1', 'H1']);
  assert.deepEqual(out.projects.map((p) => p.bullets.length), [2, 2, 2]);
  assert.deepEqual(out.projects[0].bullets, ['One', 'Two']);
  assert.deepEqual(out.projects[1].bullets, ['Reworded one', 'Reworded two']);
});

test('headlines lose seniority, locations and IDs', async () => {
  const { cleanHeadline } = await import('./tailor.merge');
  assert.equal(cleanHeadline('Senior Solutions Engineer (Remote Europe)'), 'Solutions Engineer');
  assert.equal(cleanHeadline('Lead Full Stack Developer - Dubai, UAE'), 'Full Stack Developer');
  assert.equal(cleanHeadline('Software Engineer II, Platform'), 'Software Engineer');
  assert.equal(cleanHeadline('Junior React Developer'), 'Junior React Developer');
});

test('added skills must be short names, not requirement sentences', async () => {
  const { cleanSkill } = await import('./tailor.merge');
  assert.equal(cleanSkill('CI/CD'), 'CI/CD');
  assert.equal(cleanSkill('OAuth.'), 'OAuth');
  assert.equal(cleanSkill('Building and maintaining relationships with clients'), '');
  assert.equal(cleanSkill('JavaScript and/or Python'), '');
  assert.equal(cleanSkill('Solid understanding of cloud'), '');
});

test('a skill already listed in a longer form is not added again', () => {
  const cv = mergeTailored(CvSchema.parse({ ...base, skills: { Cloud: ['AWS (ECS, Lambda)'] } }), {
    ...tailored,
    addedSkills: [{ category: 'Cloud', skills: ['AWS', 'Terraform'] }],
  });
  assert.deepEqual(cv.addedSkills, ['Terraform']);
});

test('summary and bullets that copy work from the job post fall back to the real CV', () => {
  const job = 'Senior Solutions Engineer. You will lead technical discovery sessions, product evaluations and proofs of concept for enterprise customers.';
  const out = mergeTailored(
    base,
    {
      ...tailored,
      summary: 'Developer with a proven track record of leading technical discovery sessions and proofs of concept for enterprise customers.',
      experience: [{ index: 0, bullets: ['Built 12 client sites', 'Cut load time by 40% during enterprise discovery sessions'] }],
    },
    job,
  );
  assert.equal(out.summary, base.summary);
  assert.deepEqual(out.experience[0].bullets, ['Built 12 client sites', 'Cut load time by 40%']);
  // An honest rewrite that only uses the CV's own words is kept.
  const ok = mergeTailored(base, { ...tailored, summary: 'Full Stack Developer who builds NestJS APIs on PostgreSQL and React pages.' }, job);
  assert.equal(ok.summary, 'Full Stack Developer who builds NestJS APIs on PostgreSQL and React pages.');
});

test('"Used Docker" is the skill Docker, which is already listed', async () => {
  const { cleanSkill } = await import('./tailor.merge');
  assert.equal(cleanSkill('Used Docker'), 'Docker');
  assert.equal(cleanSkill('Experience with OAuth'), 'OAuth');
});

test('a bullet copied from another entry is not accepted', () => {
  const cv = CvSchema.parse({
    ...base,
    projects: [
      { name: 'Router', stack: ['n8n'], bullets: ['Automated claim checks in n8n.', 'Added error handling and logging.'] },
      { name: 'SehatScan', stack: ['React Native'], bullets: ['Built the patient app in React Native.', 'Connected both apps to a NestJS backend with OTP.'] },
    ],
  });
  const out = mergeTailored(cv, {
    ...tailored,
    projectOrder: [0, 1],
    projects: [{ index: 0, bullets: ['Automated claim checks with n8n workflows.', 'Connected both apps to a NestJS backend with OTP and role-based access.'] }],
  }, 'Automation engineer, n8n workflows.');
  assert.deepEqual(out.projects[0].bullets, ['Automated claim checks with n8n workflows.', 'Added error handling and logging.']);
});

test('work in progress is never rewritten as finished', () => {
  const cv = CvSchema.parse({ ...base, projects: [{ name: 'Tracker', bullets: ['Building a daily tracker of new registrations.'] }] });
  const out = mergeTailored(cv, { ...tailored, projectOrder: [0], projects: [{ index: 0, bullets: ['Built a daily tracker of new registrations.'] }] });
  assert.deepEqual(out.projects[0].bullets, ['Building a daily tracker of new registrations.']);
});
