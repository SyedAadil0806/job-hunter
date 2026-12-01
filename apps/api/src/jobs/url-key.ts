/**
 * One key per job link, so the same posting found on two sites (or twice on one)
 * is stored once, even when the two links differ only by tracking codes.
 *
 * Follows career-ops (url-key.mjs, https://github.com/career-ops-hq/career-ops).
 * MIT License, Copyright (c) 2026 Santiago Fernández de Valderrama.
 * Full notice: THIRD_PARTY_NOTICES.md.
 *
 * Strip too little on purpose. Two different jobs sharing a key would hide one of
 * them silently; two keys for the same job only leaves a visible duplicate.
 * So only known tracking parameters are removed, and every other parameter stays.
 */
const TRACKING_PARAMS = [
  /^utm_/i,
  /^gh_src$/i,
  /^fbclid$/i,
  /^gclid$/i,
  /^mc_cid$/i,
  /^mc_eid$/i,
  /^igshid$/i,
  /^_hsenc$/i,
  /^_hsmi$/i,
  /^trk$/i,
  /^trackingid$/i,
  /^refid$/i,
];

/** Links like these point at many jobs, not one, so they can't identify a posting. */
const GENERIC_PATH = /^\/?(?:(?:careers?|jobs?|vacancies|openings|apply|join-us|en)\/?)*$/i;

export function urlKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const host = url.hostname.toLowerCase().replace(/\.$/, '');

  // LinkedIn job links carry the job id in the path, with a title slug that can change.
  const linkedIn = /(^|\.)linkedin\.com$/.test(host) && /\/jobs\/view\/(?:[^/]*?-)?(\d{6,})/.exec(url.pathname);
  if (linkedIn) return `https://linkedin.com/jobs/view/${linkedIn[1]}`;

  const params = [...url.searchParams.entries()]
    .filter(([k]) => !TRACKING_PARAMS.some((p) => p.test(k)))
    .sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv));
  const path = url.pathname.replace(/\/+$/, '');
  if (!params.length && GENERIC_PATH.test(path)) return null;

  const query = params.length ? `?${new URLSearchParams(params)}` : '';
  return `https://${host}${url.port ? `:${url.port}` : ''}${path}${query}`.slice(0, 500);
}
