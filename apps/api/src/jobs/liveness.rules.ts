/**
 * Rules that decide from a fetched job page whether the job is still open.
 *
 * Several patterns and the order of checks are adapted from career-ops
 * (liveness-core.mjs), https://github.com/career-ops-hq/career-ops:
 *
 *   MIT License
 *   Copyright (c) 2026 Santiago Fernández de Valderrama
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 *
 * The rule both projects share: only call a job closed on clear proof. Wrongly
 * hiding an open job costs more than showing a warning on a closed one.
 */
import { htmlToText } from '../sources/http';

export type LinkState = 'open' | 'closed' | 'unknown';

export interface PageVerdict {
  state: LinkState;
  /** Short plain-English reason, for logs and tests. */
  reason: string;
}

/** Curly quotes become plain ones and accents are dropped, so one spelling of each pattern is enough. */
export function normalizeForMatch(text: string, keepLineBreaks = false): string {
  return text
    .replace(/&rsquo;|&lsquo;|[‘’ʼ′´`]/g, "'")
    .replace(/&ldquo;|&rdquo;|[“”″]/g, '"')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, (run) => (keepLineBreaks && run.includes('\n') ? '\n' : ' '));
}

/** Clear statements that this posting is closed. Checked before the Apply button, so they win over it. */
const HARD_CLOSED = [
  /no longer (available|accepting|active|open|taking applications)/i,
  /not accepting applications/i,
  /\b(?:job|position|role|posting|opening|vacancy|requisition|listing)\b[\s\S]{0,60}?(?<!\b(?:application|form)\s)has been (filled|closed|removed)\b(?!\s+out)/i,
  /\b(?:job|position|role|vacancy|posting|job post) (?:is|was) (?:filled|expired|removed)\b/i,
  /this (?:job|role|position)(?: listing| post)? is closed\b(?!-)/i,
  /position is probably filled/i,
  /(?:this )?job (?:posting )?has expired/i,
  /job (listing )?not found/i,
  /\bsorry,? this job was removed\b/i,
  /can't view this job because it's not available/i,
  /the page you are looking for doesn.t exist/i,
  /\bthe job you(?:'re| are) (?:looking|searching) for (?:may |might |could )?(?:have |has )?closed\b/i,
  // A trailing "?" is a question on a search page, not a statement about this job.
  /applications?\s+(?:(?:have|are|is)\s+)?closed(?!\s*\?)/i,
  /(?<!\bbe\s)closed on \d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i,
  /(?<!\bbe\s)closed on (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+\d{1,2}/i,
  /nicht mehr verfugbar/i,
  /stelle ist nicht mehr/i,
  /diese stelle (ist )?(nicht mehr|bereits) besetzt/i,
  /(cette )?offre n'est plus (disponible|en ligne|active)/i,
];

/** Weak signs: only trusted when the page has no Apply button. */
const SOFT_CLOSED = [/\bjob expired\b/i];

/** A dead job link that landed on a search page. */
const LISTING_PAGE = [/\d+\s+jobs?\s+found/i, /search for jobs page is loaded/i];

const BOT_WALL = [
  /just a moment/i,
  /performing security verification/i,
  /checking your browser/i,
  /verify you are (a |not a )?human/i,
  /enable javascript and cookies to continue/i,
  /attention required.*cloudflare/i,
  /please complete the security check/i,
];

const CLOSED_URL = [/[?&]error=true\b/i, /recruiting\.paylocity\.com\/recruiting\/jobs\/jobnotfound/i];

const APPLY_LABEL = [/\bapply\b/i, /submit application/i, /easy apply/i, /start application/i, /\bbewerben\b/i, /\bpostuler\b/i, /قدم|التقديم/];

/**
 * "Applications are accepted until the position has been filled" describes how the
 * job will end, not that it has. A match only counts when no time or condition word
 * opens its clause (within ten words, on the same line, with no punctuation between).
 */
const TIME_OR_CONDITION_CLAUSE =
  /\b(?:until|till|once|when|whenever|after|before|unless|if|whether|as soon as) (?:[^\s.,;:!?|•·]+ ){0,9}[^\s.,;:!?|•·]+$/i;

function firstStated(patterns: RegExp[], lines: string): RegExp | undefined {
  const text = lines.replace(/\n/g, ' ');
  return patterns.find((p) => {
    for (const m of text.matchAll(new RegExp(p.source, `${p.flags.replace('g', '')}g`))) {
      if (!TIME_OR_CONDITION_CLAUSE.test(lines.slice(0, m.index! + m[0].length))) return true;
    }
    return false;
  });
}

/** A numeric req id or a UUID: the posting's identity in most job links. */
const JOB_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{5,}/gi;

export function jobIdToken(url: string): string | null {
  const all = url.match(JOB_ID);
  return all ? all[all.length - 1].toLowerCase() : null;
}

/** Text of the links, buttons and submit inputs on the page (scripts removed). */
export function clickableLabels(html: string): string[] {
  const clean = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const labels: string[] = [];
  for (const m of clean.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const aria = /aria-label\s*=\s*"([^"]*)"/i.exec(m[2])?.[1];
    labels.push(htmlToText(m[3]).trim() || aria || '');
  }
  for (const m of clean.matchAll(/<input\b[^>]*type\s*=\s*"?(?:submit|button)"?[^>]*>/gi)) {
    labels.push(/value\s*=\s*"([^"]*)"/i.exec(m[0])?.[1] ?? '');
  }
  return labels.map((l) => normalizeForMatch(l).trim()).filter((l) => l && l.length <= 60);
}

const MIN_CONTENT_CHARS = 300;

/**
 * Order matters (from career-ops): hard "gone" signals, then blocks, then clear
 * closed wording, then the Apply button, and only then the weak signals.
 */
export function judgePage(status: number, requestedUrl: string, finalUrl: string, html: string): PageVerdict {
  if (status === 404 || status === 410) return { state: 'closed', reason: `HTTP ${status}` };
  if (status !== 200) return { state: 'unknown', reason: `HTTP ${status}` };

  const lines = normalizeForMatch(htmlToText(html), true);
  const text = lines.replace(/\n/g, ' ');

  const wall = BOT_WALL.find((p) => p.test(text));
  if (wall) return { state: 'unknown', reason: 'bot check' };

  if (CLOSED_URL.some((p) => p.test(finalUrl))) return { state: 'closed', reason: `redirected to ${finalUrl}` };

  const closed = firstStated(HARD_CLOSED, lines);
  if (closed) return { state: 'closed', reason: `page says closed (${closed.source})` };

  // The link carried a job id but we landed somewhere without it: we're reading another page.
  const id = jobIdToken(requestedUrl);
  if (id && finalUrl && !finalUrl.toLowerCase().includes(id)) return { state: 'unknown', reason: 'redirected away from the job' };

  if (clickableLabels(html).some((l) => APPLY_LABEL.some((p) => p.test(l)))) return { state: 'open', reason: 'Apply button found' };

  if (SOFT_CLOSED.some((p) => p.test(text))) return { state: 'closed', reason: 'page says job expired' };
  if (LISTING_PAGE.some((p) => p.test(text))) return { state: 'closed', reason: 'landed on a job search page' };

  if (text.trim().length < MIN_CONTENT_CHARS) return { state: 'unknown', reason: 'page is built by JavaScript' };
  return { state: 'unknown', reason: 'no Apply button found' };
}
