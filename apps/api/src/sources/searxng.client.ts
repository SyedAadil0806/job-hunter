import { fetchJson } from './http';

export interface SearxResult {
  url?: string;
  title?: string;
  content?: string;
  publishedDate?: string | null;
}

/** The SearXNG address, or undefined when it isn't set up. */
export const searxngBase = () => process.env.SEARXNG_URL?.replace(/\/$/, '') || undefined;

/** Search results as numbered text for an AI prompt: titles and short snippets only. */
export const numberedResults = (results: SearxResult[]) =>
  results.map((r, i) => `[${i}] ${r.title ?? ''}\n${(r.content ?? '').slice(0, 400)}`).join('\n\n');

/** One search on the homelab's SearXNG. Results from the last month only. */
export async function searxSearch(base: string, q: string, timeRange: 'month' | 'week' = 'month'): Promise<SearxResult[]> {
  const params = new URLSearchParams({ q, format: 'json', language: 'en', time_range: timeRange });
  const data = await fetchJson<{ results?: SearxResult[] }>(`${base}/search?${params}`, {}, { retries: 1 });
  // Brave sometimes returns broken links like "http:///go/...".
  return (data.results ?? []).filter((r) => r.url && !/^https?:\/\/\//.test(r.url));
}
