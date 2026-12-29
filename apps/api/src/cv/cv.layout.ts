import { Cv } from './cv.schema';

/**
 * The CV as a flat list of blocks, in the exact order a reader (or an ATS
 * parser) should see them. The PDF and Word renderers both draw this list
 * top to bottom, so the two files always say the same thing in the same order.
 *
 * ATS rules this layout follows:
 * - One column, everything left-aligned, read top to bottom. Dates sit on the
 *   title line after a "|", never right-aligned: many parsers read
 *   right-aligned dates first and attach them to the wrong job.
 * - Standard section names that parsers look for.
 * - "Job title, Company | dates" on one line, then the bullets.
 * - Plain characters only (see `atsText`).
 */
export type Block =
  | { kind: 'name'; text: string }
  | { kind: 'headline'; text: string }
  | { kind: 'contact'; parts: { text: string; link?: string }[] }
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'labelled'; label: string; text: string }
  /** Bold title, then ", detail | when" on the same line, then bullets. */
  | { kind: 'entry'; title: string; detail: string; when: string; bullets: string[] }
  /** Bullets with no title (certifications, interests). */
  | { kind: 'list'; items: string[] };

/** The text after the bold title: ", detail | when". */
export function entryTail(b: { detail: string; when: string }): string {
  return `${b.detail ? `, ${b.detail}` : ''}${b.when ? ` | ${b.when}` : ''}`;
}

const REPLACEMENTS: [RegExp, string][] = [
  [/\s*[·•▪◦●]\s*/g, ', '], // "React · Next.js" -> "React, Next.js"
  [/\s+[—―]\s+/g, ' - '],
  [/[—―‒–−]/g, '-'],
  [/[‘’‚′]/g, "'"],
  [/[“”„″]/g, '"'],
  [/…/g, '...'],
  [/→/g, 'to'],
  [/≥/g, '>='],
  [/≤/g, '<='],
  [/[  -​  　]/g, ' '],
  [/[‌‍﻿]/g, ''],
];

/**
 * Plain text that every ATS reads the same way: dashes, quotes and odd symbols
 * become plain ones, and anything outside Latin-1 (emoji, arrows) is dropped.
 * Latin-1 accents like "é" are kept.
 */
export function atsText(s: string): string {
  let out = s;
  for (const [re, to] of REPLACEMENTS) out = out.replace(re, to);
  return out
    .replace(/[^\t\n\x20-\x7e¡-ÿ]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/,\s*,/g, ',')
    .replace(/\(\s*,\s*/g, '(')
    .trim();
}

const dates = (start: string | undefined, end: string | undefined) => (start && end ? `${start} - ${end}` : (start ?? end ?? ''));
const commas = (parts: (string | undefined)[]) => parts.map((p) => p?.trim()).filter(Boolean).join(', ');

/** "linkedin.com/in/x" -> "https://linkedin.com/in/x", so the link works when clicked. */
const href = (s: string) => (/^https?:\/\//i.test(s) ? s : `https://${s}`);
/** Shown without "https://": shorter, and parsers find it either way. */
const shown = (s: string) => s.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

export function cvBlocks(cv: Cv): Block[] {
  const t = atsText;
  const c = cv.contact;
  const blocks: Block[] = [
    { kind: 'name', text: t(cv.name) },
    { kind: 'headline', text: t(cv.title) },
  ];

  const line1: { text: string; link?: string }[] = [c.location, c.phone].filter(Boolean).map((s) => ({ text: t(s!) }));
  line1.push({ text: t(c.email), link: `mailto:${c.email.trim()}` });
  blocks.push({ kind: 'contact', parts: line1 });
  const line2 = [c.linkedin, c.github, c.portfolio].filter(Boolean).map((s) => ({ text: t(shown(s!)), link: href(s!.trim()) }));
  if (line2.length) blocks.push({ kind: 'contact', parts: line2 });

  blocks.push({ kind: 'heading', text: 'Professional Summary' }, { kind: 'paragraph', text: t(cv.summary) });

  const skillRows = Object.entries(cv.skills).filter(([, list]) => list.length);
  if (skillRows.length) {
    blocks.push({ kind: 'heading', text: 'Technical Skills' });
    for (const [cat, list] of skillRows) blocks.push({ kind: 'labelled', label: t(cat), text: t(list.join(', ')) });
  }

  if (cv.experience.length) {
    blocks.push({ kind: 'heading', text: 'Work Experience' });
    for (const e of cv.experience) {
      blocks.push({ kind: 'entry', title: t(e.role), detail: t(commas([e.company, e.location])), when: t(dates(e.start, e.end)), bullets: e.bullets.map(t) });
    }
  }

  // Projects keep their own sections ("Automation Projects", "Homelab Projects"...), in the order they first appear.
  const sections = [...new Set(cv.projects.map((p) => p.section || 'Projects'))];
  for (const section of sections) {
    blocks.push({ kind: 'heading', text: t(section) });
    for (const p of cv.projects.filter((x) => (x.section || 'Projects') === section)) {
      const detail = commas([p.subtitle, ...p.stack, p.link && shown(p.link)]);
      blocks.push({ kind: 'entry', title: t(p.name), detail: t(detail), when: t(dates(p.start, p.end)), bullets: p.bullets.map(t) });
    }
  }

  if (cv.education.length) {
    blocks.push({ kind: 'heading', text: 'Education' });
    for (const e of cv.education) {
      blocks.push({ kind: 'entry', title: t(e.degree), detail: t(commas([e.school, e.location])), when: t(dates(e.start, e.end)), bullets: e.details.map(t) });
    }
  }

  const extras = [...cv.certifications, ...cv.interests].map(t).filter(Boolean);
  if (extras.length) {
    blocks.push({ kind: 'heading', text: cv.interests.length ? 'Certifications and Interests' : 'Certifications' });
    blocks.push({ kind: 'list', items: extras });
  }

  return blocks;
}

/** The whole CV as plain text in reading order: what an ATS should extract. */
export function cvPlainText(cv: Cv): string {
  return cvBlocks(cv)
    .map((b) => {
      switch (b.kind) {
        case 'contact':
          return b.parts.map((p) => p.text).join(' | ');
        case 'heading':
          return `\n${b.text.toUpperCase()}`;
        case 'labelled':
          return `${b.label}: ${b.text}`;
        case 'entry':
          return [`${b.title}${entryTail(b)}`, ...b.bullets.map((x) => `- ${x}`)].join('\n');
        case 'list':
          return b.items.map((x) => `- ${x}`).join('\n');
        default:
          return b.text;
      }
    })
    .join('\n');
}
