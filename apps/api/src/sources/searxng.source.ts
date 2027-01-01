import { SearchConfig } from '../config/search-config.schema';
import { urlKey } from '../jobs/url-key';
import { USER_AGENT } from './http';
import { isJobPostLink, parseJobPosting } from './job-posting';
import { searxngBase, searxSearch } from './searxng.client';
import { JobSource, RawJob } from './source.types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pages read per run, and how many at once. Keeps the run short and polite. */
const MAX_PAGES_PER_RUN = 30;
const PAGES_AT_ONCE = 4;
/** Pause between searches: the search engines behind SearXNG rate-limit, and Idea Finder shares them. */
const PAUSE_BETWEEN_SEARCHES_MS = 4_000;

/**
 * Jobs found through SearXNG, the self-hosted search engine on the homelab, reached
 * over Tailscale. It finds single job posts that never reach Google Jobs, mostly on the
 * hiring tools startups use (Lever, Greenhouse, Ashby, Workable). Each result page is
 * read once, and only pages with schema.org JobPosting data become jobs.
 *
 * Off unless SEARXNG_URL is set. When the homelab is off, this source fails on its
 * own and the run carries on.
 */
export class SearxngSource implements JobSource {
  readonly name = 'searxng';
  readonly label = 'company site';

  isEnabled() {
    return Boolean(searxngBase());
  }

  async fetchJobs(config: SearchConfig): Promise<RawJob[]> {
    const base = searxngBase()!;
    const maxSearches = Number(process.env.SEARXNG_MAX_SEARCHES_PER_RUN ?? 4);
    const queries = config.searxngQueries;
    if (!queries.length || maxSearches <= 0) return [];

    // Different searches every 12 hours, like Google Jobs, so all of them get used.
    const halfDay = Math.floor(Date.now() / 4.32e7);
    const picked = Array.from({ length: Math.min(maxSearches, queries.length) }, (_, i) => queries[(halfDay * maxSearches + i) % queries.length]);

    const links = new Map<string, string>(); // urlKey -> url
    // Links found without the date filter: their page must show a posting date.
    const needsDate = new Set<string>();
    for (const [i, q] of picked.entries()) {
      if (i > 0) await sleep(PAUSE_BETWEEN_SEARCHES_MS);
      // Only Brave and Google can filter by date, and they often rate-limit a home IP.
      // Then the search runs again without it, so Yahoo, Mojeek and Startpage answer.
      let results = await searxSearch(base, q, 'month');
      let anyTime = false;
      if (!results.length) {
        await sleep(PAUSE_BETWEEN_SEARCHES_MS);
        results = await searxSearch(base, q, null);
        anyTime = true;
      }
      for (const r of results) {
        if (!r.url || !isJobPostLink(r.url) || !looksLikeTarget(r.title ?? '', config)) continue;
        const key = urlKey(r.url);
        if (key && !links.has(key)) {
          links.set(key, r.url);
          if (anyTime) needsDate.add(key.slice(0, 300));
        }
      }
    }

    const todo = [...links.entries()].slice(0, MAX_PAGES_PER_RUN);
    const jobs: RawJob[] = [];
    for (let i = 0; i < todo.length; i += PAGES_AT_ONCE) {
      const batch = await Promise.all(todo.slice(i, i + PAGES_AT_ONCE).map(([key, url]) => this.readJob(key, url)));
      for (const job of batch) if (job && (job.postedAt || !needsDate.has(job.externalId))) jobs.push(job);
    }
    return jobs;
  }

  private async readJob(key: string, url: string): Promise<RawJob | null> {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return null;
      const posting = parseJobPosting(await res.text());
      if (!posting) return null;
      return { source: this.name, externalId: key.slice(0, 300), url, ...posting };
    } catch {
      return null; // one unreadable page never stops the others
    }
  }
}

/**
 * Search result titles usually hold the job title ("Acme - Junior React Developer").
 * Checking them first saves reading pages for roles the filter would drop anyway.
 * A title with none of our words is still read when it names no role at all.
 */
function looksLikeTarget(title: string, config: SearchConfig): boolean {
  const t = ` ${title.toLowerCase()} `;
  if (config.titleExclude.some((w) => t.includes(w.toLowerCase()))) return false;
  if (config.titleMustInclude.some((w) => t.includes(w.toLowerCase()))) return true;
  return !/\b(manager|sales|marketing|designer|accountant|analyst|recruiter|executive|officer|assistant|specialist|consultant)\b/i.test(title);
}
