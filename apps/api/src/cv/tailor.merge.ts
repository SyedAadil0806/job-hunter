import { z } from 'zod';
import { atsText } from './cv.layout';
import { hasKeyword } from './ats';
import { allSkills as cvSkillSet, Cv } from './cv.schema';

/** What the AI sends back for one job. */
export const TailoredSchema = z.object({
  /** Headline for this job, usually the job's own title. Empty = use `titleIndex`. */
  headline: z.string().default(''),
  /** Index into [title, ...titleOptions], used when `headline` is empty. */
  titleIndex: z.number().int().min(0).default(0),
  summary: z.string().min(20),
  skillCategoryOrder: z.array(z.string()),
  skillOrder: z.array(z.object({ category: z.string(), skills: z.array(z.string()) })),
  /** Skills and keywords the job asks for that the CV doesn't list yet. */
  addedSkills: z.array(z.object({ category: z.string(), skills: z.array(z.string()) })).default([]),
  experience: z.array(z.object({ index: z.number().int().min(0), bullets: z.array(z.string()) })),
  projectOrder: z.array(z.number().int().min(0)),
  projects: z.array(z.object({ index: z.number().int().min(0), bullets: z.array(z.string()) })),
  /** Written in its own step now (see TailoringService.writeCoverLetter); kept for older replies. */
  coverLetter: z.string().default(''),
  keywordsUsed: z.array(z.string()).default([]),
});
export type Tailored = z.infer<typeof TailoredSchema>;

/** The tailored CV plus what was added for this job, so you know what to prepare. */
export type TailoredCv = Cv & { addedSkills?: string[] };

const numbersIn = (s: string) => new Set(s.match(/\d+(?:[.,]\d+)?%?/g) ?? []);

/**
 * Bullets can be reworded freely, with two limits: no number that isn't in the
 * original entry (made-up metrics fall apart in an interview or reference
 * check), and every number in the original bullet stays (metrics are what
 * recruiters look for).
 */
function safeBullets(original: string[], proposed: string[] | undefined, fits: (bullet: string) => boolean = () => true): string[] {
  if (!proposed || proposed.length !== original.length) return original;
  const known = numbersIn(original.join(' '));
  return proposed.map((b, i) => {
    // The renderer draws the bullet; a "- " or "• " from the AI would show twice.
    const text = b.replace(/^\s*(?:[-*\u2022]\s+)+/, '').trim();
    if (!text) return original[i];
    const nums = numbersIn(text);
    for (const n of nums) if (!known.has(n)) return original[i];
    for (const n of numbersIn(original[i])) if (!nums.has(n)) return original[i];
    if (!fits(text)) return original[i];
    // Work in progress stays in progress: "Building a tracker" must not become "Built a tracker".
    const ing = (x: string) => /^\w+ing\b/i.test(x.trim());
    if (ing(original[i]) !== ing(text)) return original[i];
    return text;
  });
}

const key = (s: string) => s.trim().toLowerCase();

/** Common words that say nothing about what someone did. */
const PLAIN = new Set(
  'with that this from into their they them have been were will your about across while using used based over each also more such other within through including ensure ensuring strong proven skilled expertise experience experienced professional develop developed developing developer build built building create created work worked working deliver delivered high quality across various solid modern clients client team teams business'.split(' '),
);
const stem = (w: string) => w.slice(0, 6);
const contentWords = (s: string) =>
  (s.toLowerCase().match(/[a-z][a-z+#/.-]{3,}/g) ?? []).map((w) => w.replace(/[.-]+$/, '')).filter((w) => w.length >= 4 && !PLAIN.has(w));

/**
 * Words the AI copied from the job post that the CV gives no basis for.
 * "Led technical discovery sessions for enterprise customers" in a summary,
 * when the CV never mentions any of it, is a claim the candidate can't back.
 */
export function unbackedClaims(text: string, cvText: string, jobText: string): string[] {
  if (!jobText) return [];
  const cv = new Set(contentWords(cvText).map(stem));
  const job = new Set(contentWords(jobText).map(stem));
  return [...new Set(contentWords(text).filter((w) => job.has(stem(w)) && !cv.has(stem(w))))];
}
/**
 * A skill is a short name ("OAuth", "CI/CD", "Kubernetes"). Small models
 * sometimes copy whole requirement sentences instead; those are dropped, not cut.
 */
export function cleanSkill(s: string): string {
  // "Used Docker" / "Experience with OAuth" -> "Docker" / "OAuth".
  const out = atsText(s).replace(/[.;:]+$/, '').replace(/^(used|using|use of|experience (with|in)|knowledge of|proficiency (with|in))\s+/i, '').trim();
  if (!out || out.length > 32 || out.split(/\s+/).length > 4) return '';
  if (/\b(and\/or|experience|understanding|knowledge|ability|years?|working with|familiarity)\b/i.test(out)) return '';
  return out;
}
const cleanCategory = (s: string) => atsText(s).replace(/[.;:]+$/, '').trim().slice(0, 40);

/**
 * The job's title as a CV headline, minus what isn't about the role:
 * "Senior Solutions Engineer (Remote Europe)" -> "Solutions Engineer".
 * Seniority words are dropped so the CV never claims a level you don't have.
 */
export function cleanHeadline(s: string): string {
  return atsText(s)
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .split(/\s+[-|/]\s+|,\s+/)[0]
    .replace(/\b(senior|sr\.?|lead|principal|staff|head of|chief|mid[- ]level|ii|iii|iv)\b/gi, ' ')
    .replace(/\b(m\/f\/d|f\/m\/d|w\/m\/d)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

/** Put the AI's changes on top of the real CV. Employers, roles, dates and education never change. */
export function mergeTailored(base: Cv, t: Tailored, jobText = ''): TailoredCv {
  const cvText = `${JSON.stringify(base)} ${t.headline}`;
  const claims = (s: string) => unbackedClaims(s, cvText, jobText);
  const cvSkills = [...cvSkillSet(base), ...Object.values(base.skills).flat().map(key)];
  const jobStems = new Set(contentWords(jobText).map(stem));
  /**
   * A reworded bullet must still be about its own entry:
   * - at most one word from the job post that the CV doesn't back (a keyword swap, not new work);
   * - no tool from elsewhere in the CV ("NestJS" moved from SehatScan into an n8n project);
   * - at most 3 new words that are neither in this entry nor in the job (plain rewording).
   */
  const fitsEntry = (entryText: string) => (bullet: string) => {
    if (claims(bullet).length > 1) return false;
    if (cvSkills.some((sk) => sk.length > 1 && hasKeyword(bullet, sk) && !hasKeyword(entryText, sk))) return false;
    const own = new Set(contentWords(entryText).map(stem));
    const fresh = new Set(contentWords(bullet).map(stem).filter((w) => !own.has(w) && !jobStems.has(w)));
    return fresh.size <= 3;
  };
  // Skills: reorder what's there, then add what the job asks for.
  const baseCats = Object.keys(base.skills);
  const catOrder = [
    ...t.skillCategoryOrder.filter((c, i, a) => baseCats.includes(c) && a.indexOf(c) === i),
    ...baseCats.filter((c) => !t.skillCategoryOrder.includes(c)),
  ];
  const orderByCat = new Map(t.skillOrder.map((s) => [s.category, s.skills]));
  const skills: Cv['skills'] = {};
  for (const cat of catOrder) {
    const real = base.skills[cat];
    const lower = new Map(real.map((s) => [key(s), s]));
    const ordered: string[] = [];
    for (const s of orderByCat.get(cat) ?? []) {
      const hit = lower.get(key(s));
      if (hit && !ordered.includes(hit)) ordered.push(hit);
    }
    skills[cat] = [...ordered, ...real.filter((s) => !ordered.includes(s))];
  }

  const have = new Set(Object.values(skills).flat().map(key));
  const added: string[] = [];
  const newCats: Cv['skills'] = {};
  for (const group of t.addedSkills) {
    // An existing category (any case), or one "Additional Skills" row: no made-up category names.
    const existing = catOrder.find((c) => key(c) === key(cleanCategory(group.category)));
    const cat = 'Additional Skills';
    const list = existing ? skills[existing] : (newCats[Object.keys(newCats).find((c) => key(c) === key(cat)) ?? cat] ??= []);
    const fresh: string[] = [];
    for (const raw of group.skills) {
      const s = cleanSkill(raw);
      // "AWS" is already there when the CV says "AWS (ECS, Lambda)".
      if (!s || [...have].some((h) => h === key(s) || h.startsWith(`${key(s)} `) || h.startsWith(`${key(s)}(`))) continue;
      have.add(key(s));
      fresh.push(s);
    }
    added.push(...fresh);
    // New skills go first in their category: they are what this job asked for.
    list.unshift(...fresh);
  }
  // New categories go right after the most relevant existing one.
  const [firstCat, ...otherCats] = catOrder;
  const allSkills: Cv['skills'] = {};
  if (firstCat) allSkills[firstCat] = skills[firstCat];
  for (const [c, list] of Object.entries(newCats)) if (list.length) allSkills[c] = list;
  for (const c of otherCats) allSkills[c] = skills[c];

  const expByIndex = new Map(t.experience.map((e) => [e.index, e.bullets]));
  const experience = base.experience.map((e, i) => ({ ...e, bullets: safeBullets(e.bullets, expByIndex.get(i), fitsEntry(JSON.stringify(e))) }));

  const projByIndex = new Map(t.projects.map((p) => [p.index, p.bullets]));
  const validOrder = t.projectOrder.filter((i, k, a) => i < base.projects.length && a.indexOf(i) === k);
  const order = [...validOrder, ...base.projects.map((_, i) => i).filter((i) => !validOrder.includes(i))];
  // Most relevant first, but only inside its own section: the sections stay where they are in the CV.
  const sections = [...new Set(base.projects.map((p) => p.section))];
  const grouped = sections.flatMap((sec) => order.filter((i) => base.projects[i].section === sec));
  const projects = grouped.map((i) => ({ ...base.projects[i], bullets: safeBullets(base.projects[i].bullets, projByIndex.get(i), fitsEntry(JSON.stringify(base.projects[i]))) }));

  // Headline: the job's own title matches best in ATS searches. It's a target, not a past job.
  const titles = [base.title, ...base.titleOptions];
  const headline = cleanHeadline(t.headline);
  const title = headline.length >= 3 ? headline : (titles[t.titleIndex] ?? base.title);

  // Summary: no number that appears nowhere in the CV (e.g. "5 years of experience").
  const cvNumbers = numbersIn(JSON.stringify(base));
  const proposedSummary = t.summary.trim().slice(0, 900);
  // ...and no work copied from the job post that the CV doesn't show.
  const summaryOk = [...numbersIn(proposedSummary)].every((n) => cvNumbers.has(n)) && claims(proposedSummary).length <= 2;

  return {
    ...base,
    title,
    summary: summaryOk ? proposedSummary : base.summary,
    skills: allSkills,
    experience,
    projects,
    addedSkills: added,
  };
}
