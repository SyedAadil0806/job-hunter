import { SearchConfig } from '../config/search-config.schema';
import { fetchJson, htmlToText, toDate } from './http';
import { JobSource, RawJob } from './source.types';

interface HimalayasJob {
  guid?: string;
  title?: string;
  companyName?: string;
  excerpt?: string;
  description?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  locationRestrictions?: string[];
  categories?: string[];
  pubDate?: number;
  applicationLink?: string;
}

/** Remote jobs open to people in the UAE: no country list, or a list that includes the UAE. */
export function openToUae(restrictions: string[] | undefined): boolean {
  if (!restrictions?.length) return true;
  return restrictions.some((r) => /united arab emirates|\buae\b|middle east|\bmena\b|\bemea\b|worldwide|anywhere/i.test(r));
}

/**
 * Himalayas public search API (free, no key). Every job is remote.
 * Jobs whose country list leaves out the UAE are skipped here, because you couldn't take them.
 */
export class HimalayasSource implements JobSource {
  readonly name = 'himalayas';
  readonly label = 'Himalayas';

  isEnabled() {
    return process.env.DISABLE_HIMALAYAS !== 'true';
  }

  async fetchJobs(config: SearchConfig): Promise<RawJob[]> {
    const out = new Map<string, RawJob>();
    for (const q of config.queries) {
      const data = await fetchJson<{ jobs?: HimalayasJob[] }>(
        `https://himalayas.app/jobs/api/search?limit=20&q=${encodeURIComponent(q)}`,
      );
      for (const j of data.jobs ?? []) {
        if (!j.guid || !j.title || !j.applicationLink || out.has(j.guid)) continue;
        if (!openToUae(j.locationRestrictions)) continue;
        const regions = j.locationRestrictions?.length ? 'includes UAE' : 'worldwide';
        out.set(j.guid, {
          source: this.name,
          externalId: j.guid,
          title: j.title,
          company: j.companyName ?? 'Unknown',
          location: `Remote (${regions})`,
          isRemote: true,
          url: j.applicationLink,
          description: htmlToText(j.description || j.excerpt),
          salary: j.minSalary
            ? `${j.currency ?? ''} ${j.minSalary.toLocaleString()}${j.maxSalary ? ` - ${j.maxSalary.toLocaleString()}` : ''}${j.salaryPeriod ? ` / ${j.salaryPeriod}` : ''}`.trim()
            : undefined,
          tags: j.categories ?? [],
          postedAt: toDate(j.pubDate),
        });
      }
    }
    return [...out.values()];
  }
}
