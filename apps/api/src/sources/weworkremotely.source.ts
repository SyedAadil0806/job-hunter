import { htmlToText, toDate, USER_AGENT } from './http';
import { JobSource, RawJob } from './source.types';

/** Developer categories on We Work Remotely (public RSS feeds). */
const FEEDS = [
  'remote-full-stack-programming-jobs',
  'remote-front-end-programming-jobs',
  'remote-back-end-programming-jobs',
];

const tag = (item: string, name: string) =>
  (item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)) ?? [])[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').trim() ?? '';

/** WWR regions that people in the UAE can work from. */
const OPEN_REGION = /anywhere|worldwide|middle east|emea|asia|europe.*africa/i;

/** Parses one RSS feed into jobs. Exported for tests. */
export function parseWwrFeed(xml: string, source = 'weworkremotely'): RawJob[] {
  const jobs: RawJob[] = [];
  for (const item of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const link = tag(item, 'link') || tag(item, 'guid');
    const fullTitle = htmlToText(tag(item, 'title'));
    if (!link || !fullTitle) continue;
    // Titles look like "Company: Job title".
    const split = fullTitle.indexOf(': ');
    const company = split > 0 ? fullTitle.slice(0, split) : 'Unknown';
    const title = split > 0 ? fullTitle.slice(split + 2) : fullTitle;
    const region = htmlToText(tag(item, 'region'));
    const countries = htmlToText(tag(item, 'country'));
    if (!OPEN_REGION.test(region) && !/united arab emirates/i.test(countries)) continue;
    jobs.push({
      source,
      externalId: link,
      title,
      company,
      location: `Remote (${region || 'worldwide'})`,
      isRemote: true,
      url: link,
      description: htmlToText(htmlToText(tag(item, 'description'))),
      tags: [htmlToText(tag(item, 'category'))].filter(Boolean),
      postedAt: toDate(tag(item, 'pubDate')),
    });
  }
  return jobs;
}

/** We Work Remotely RSS (free, no key). The dashboard links each job back to WWR. */
export class WeWorkRemotelySource implements JobSource {
  readonly name = 'weworkremotely';
  readonly label = 'We Work Remotely';

  isEnabled() {
    return process.env.DISABLE_WWR !== 'true';
  }

  async fetchJobs(): Promise<RawJob[]> {
    const out = new Map<string, RawJob>();
    for (const feed of FEEDS) {
      const res = await fetch(`https://weworkremotely.com/categories/${feed}.rss`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from weworkremotely.com`);
      for (const j of parseWwrFeed(await res.text(), this.name)) out.set(j.externalId, j);
    }
    return [...out.values()];
  }
}
