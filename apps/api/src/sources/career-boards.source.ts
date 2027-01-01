import { SearchConfig } from '../config/search-config.schema';
import { fetchJson, htmlToText, toDate } from './http';
import { JobSource, RawJob, REMOTE_WORDS } from './source.types';

interface GreenhouseJob {
  id: number | string;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  content?: string;
  first_published?: string;
  updated_at?: string;
  company_name?: string;
}

interface LeverJob {
  id: string;
  text: string;
  hostedUrl: string;
  categories?: { location?: string; commitment?: string; team?: string; allLocations?: string[] };
  descriptionPlain?: string;
  additionalPlain?: string;
  workplaceType?: string;
  createdAt?: number;
}

interface AshbyJob {
  id: string;
  title: string;
  jobUrl: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  descriptionPlain?: string;
  publishedAt?: string;
  department?: string;
  isListed?: boolean;
}

/**
 * Career pages often say "Remote, United Kingdom", which means you must live there.
 * A remote job counts only if it names no place, or a place you can work from (UAE, EMEA, worldwide).
 */
export function remoteFromUae(location: string): boolean {
  if (!REMOTE_WORDS.test(location)) return false;
  const places = location.replace(new RegExp(REMOTE_WORDS.source, 'gi'), ' ').replace(/[^a-z]+/gi, ' ').trim();
  return !places || /united arab emirates|\buae\b|dubai|abu dhabi|\bemea\b|middle east|\bmena\b|anywhere|worldwide|global/i.test(places);
}

const pretty = (slug: string) => slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function fromGreenhouse(board: string, j: GreenhouseJob): RawJob {
  const location = j.location?.name ?? '';
  return {
    source: 'careers',
    externalId: `greenhouse:${board}:${j.id}`,
    title: j.title,
    company: j.company_name || pretty(board),
    location,
    isRemote: remoteFromUae(location),
    url: j.absolute_url,
    // Greenhouse sends the HTML escaped, so it is decoded twice.
    description: htmlToText(htmlToText(j.content)),
    tags: [],
    postedAt: toDate(j.first_published ?? j.updated_at),
  };
}

export function fromLever(company: string, j: LeverJob): RawJob {
  const location = j.categories?.allLocations?.join(', ') || j.categories?.location || '';
  return {
    source: 'careers',
    externalId: `lever:${company}:${j.id}`,
    title: j.text,
    company: pretty(company),
    location,
    isRemote: remoteFromUae(j.workplaceType === 'remote' ? `Remote ${location}` : location),
    url: j.hostedUrl,
    description: [j.descriptionPlain, j.additionalPlain].filter(Boolean).join('\n\n'),
    tags: [j.categories?.team, j.categories?.commitment].filter((t): t is string => Boolean(t)),
    postedAt: toDate(j.createdAt),
  };
}

export function fromAshby(board: string, j: AshbyJob): RawJob {
  const location = [j.location, ...(j.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean).join(', ');
  return {
    source: 'careers',
    externalId: `ashby:${board}:${j.id}`,
    title: j.title,
    company: pretty(board),
    location,
    isRemote: remoteFromUae(j.isRemote || j.workplaceType === 'Remote' ? `Remote ${location}` : location),
    url: j.jobUrl,
    description: j.descriptionPlain ?? '',
    tags: [j.department].filter((t): t is string => Boolean(t)),
    postedAt: toDate(j.publishedAt),
  };
}

/**
 * Company career pages on Greenhouse, Lever and Ashby. These boards publish their open jobs
 * as public JSON on purpose, so no page is scraped. The company list is in search-config.json.
 */
export class CareerBoardsSource implements JobSource {
  readonly name = 'careers';
  readonly label = 'Company career pages';

  isEnabled() {
    return process.env.DISABLE_CAREER_BOARDS !== 'true';
  }

  async fetchJobs(config: SearchConfig): Promise<RawJob[]> {
    const { greenhouse, lever, ashby } = config.careerBoards;
    const jobs: RawJob[] = [];
    const failed: string[] = [];
    // One board failing (renamed, closed) must not stop the others.
    const each = async (name: string, load: () => Promise<RawJob[]>) => {
      try {
        jobs.push(...(await load()));
      } catch {
        failed.push(name);
      }
    };
    for (const b of greenhouse) {
      await each(`greenhouse/${b}`, async () => {
        const d = await fetchJson<{ jobs?: GreenhouseJob[] }>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b)}/jobs?content=true`, {}, { retries: 1 });
        return (d.jobs ?? []).map((j) => fromGreenhouse(b, j));
      });
    }
    for (const c of lever) {
      await each(`lever/${c}`, async () => {
        const d = await fetchJson<LeverJob[]>(`https://api.lever.co/v0/postings/${encodeURIComponent(c)}?mode=json`, {}, { retries: 1 });
        return d.map((j) => fromLever(c, j));
      });
    }
    for (const b of ashby) {
      await each(`ashby/${b}`, async () => {
        const d = await fetchJson<{ jobs?: AshbyJob[] }>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b)}`, {}, { retries: 1 });
        return (d.jobs ?? []).filter((j) => j.isListed !== false).map((j) => fromAshby(b, j));
      });
    }
    if (failed.length && !jobs.length) throw new Error(`all career boards failed (${failed.join(', ')})`);
    if (failed.length) console.warn(`Career boards not reachable: ${failed.join(', ')}`);
    return jobs;
  }
}
