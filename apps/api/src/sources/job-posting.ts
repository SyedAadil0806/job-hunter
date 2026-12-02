import { htmlToText, toDate } from './http';
import { REMOTE_WORDS } from './source.types';

/**
 * Reads one job from a job page, using the schema.org JobPosting data that most
 * careers pages include so Google Jobs can list them. A page without it is skipped:
 * guessing the title and company from loose HTML would be wrong too often.
 */
export interface ParsedPosting {
  title: string;
  company: string;
  location: string;
  isRemote: boolean;
  description: string;
  salary?: string;
  postedAt?: Date;
  tags: string[];
}

type Json = Record<string, unknown>;

const asArray = <T>(v: T | T[] | undefined | null): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const nameOf = (v: unknown): string => (typeof v === 'object' && v ? str((v as Json).name) : str(v));

const COUNTRY_NAMES: Record<string, string> = { AE: 'United Arab Emirates', ARE: 'United Arab Emirates' };
const country = (v: unknown) => {
  const c = nameOf(v);
  return COUNTRY_NAMES[c.toUpperCase()] ?? c;
};

const decodeEntities = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

/** Every JSON-LD object on the page, including ones inside arrays and @graph. */
function jsonLdObjects(html: string): Json[] {
  const out: Json[] = [];
  const visit = (v: unknown) => {
    for (const item of asArray(v)) {
      if (!item || typeof item !== 'object') continue;
      out.push(item as Json);
      if ('@graph' in (item as Json)) visit((item as Json)['@graph']);
    }
  };
  for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1].trim()));
    } catch {
      // A broken block on the page: ignore it, another one may still be fine.
    }
  }
  return out;
}

function salaryOf(base: unknown): string | undefined {
  if (!base || typeof base !== 'object') return undefined;
  const b = base as Json;
  const v = (typeof b.value === 'object' && b.value ? b.value : b) as Json;
  const min = str(v.minValue);
  const max = str(v.maxValue);
  const one = str(v.value);
  const amount = min && max ? `${min} - ${max}` : min || max || one;
  if (!amount) return undefined;
  const unit = str(v.unitText).toLowerCase();
  return [str(b.currency), amount, unit && `per ${unit}`].filter(Boolean).join(' ');
}

export function parseJobPosting(html: string, now = new Date()): ParsedPosting | null {
  const posting = jsonLdObjects(html).find((o) => asArray(o['@type'] as string | string[]).includes('JobPosting'));
  if (!posting) return null;

  const title = htmlToText(decodeEntities(str(posting.title))).trim();
  const company = nameOf(posting.hiringOrganization);
  if (!title || !company) return null;

  // An expired posting: skip it rather than spend a link check and an AI call on it.
  const validThrough = toDate(str(posting.validThrough));
  if (validThrough && validThrough.getTime() < now.getTime()) return null;

  const places = asArray(posting.jobLocation as Json | Json[]).map((loc) => {
    const a = (loc?.address ?? {}) as Json;
    return [str(a.addressLocality), str(a.addressRegion), country(a.addressCountry)].filter(Boolean).join(', ');
  });
  const allowed = asArray(posting.applicantLocationRequirements as unknown).map(country).filter(Boolean);
  const isRemote =
    asArray(posting.jobLocationType as string | string[]).some((t) => /telecommute|remote/i.test(t)) ||
    REMOTE_WORDS.test(`${title} ${places.join(' ')}`);

  const onSite = [...new Set(places.filter(Boolean))].join('; ');
  const location = onSite || (isRemote ? (allowed.length ? `Remote (${allowed.join(', ')})` : 'Remote') : 'Unknown');

  return {
    title,
    company,
    location,
    isRemote,
    description: htmlToText(decodeEntities(str(posting.description))).trim(),
    salary: salaryOf(posting.baseSalary),
    postedAt: toDate(str(posting.datePosted)),
    tags: asArray(posting.employmentType as string | string[]).map(str).filter(Boolean),
  };
}

/** Sites covered by other sources, or whose terms don't allow reading their pages. */
const SKIP_HOSTS =
  /(^|\.)(linkedin|indeed|glassdoor|bayt|naukrigulf|gulftalent|monster|wellfound|angel|ziprecruiter|jooble|jobrapido|talent|facebook|instagram|twitter|x|youtube|reddit|wikipedia)\.[a-z.]+$/i;

/** Hiring tools many startups use. Their single-job links have a clear shape. */
const ATS_JOB_LINK = [
  /^jobs\.lever\.co\/[^/]+\/[0-9a-f-]{20,}/i,
  /^(boards|job-boards)\.greenhouse\.io\/[^/]+\/jobs\/\d+/i,
  /^jobs\.ashbyhq\.com\/[^/]+\/[0-9a-f-]{20,}/i,
  /^apply\.workable\.com\/[^/]+\/j\/[0-9a-z]+/i,
  /^[^/]+\.bamboohr\.com\/careers\/\d+/i,
  /^[^/]+\.recruitee\.com\/o\/[^/]+/i,
  /^[^/]+\.breezy\.hr\/p\/[^/]+/i,
  /^jobs\.smartrecruiters\.com\/[^/]+\/\d+/i,
  /^[^/]+\.teamtailor\.com\/jobs\/\d+/i,
  /^[^/]+\.jobs\.personio\.(de|com)\/job\/\d+/i,
];

/** A company careers page for one job, e.g. /careers/junior-react-developer-123. */
const CAREERS_JOB_PATH = /\/(jobs?|careers?|positions?|vacanc(y|ies)|openings?)\/[^/?#]*(\d|[a-z]+-[a-z]+-[a-z]+)[^/?#]*\/?$/i;

/** True when a search result looks like one job post we may read. */
export function isJobPostLink(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname) return false;
  if (SKIP_HOSTS.test(url.hostname)) return false;
  const hostAndPath = `${url.hostname}${url.pathname}`;
  return ATS_JOB_LINK.some((p) => p.test(hostAndPath)) || CAREERS_JOB_PATH.test(url.pathname);
}
