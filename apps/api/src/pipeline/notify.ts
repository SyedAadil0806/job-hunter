export interface DigestJob {
  id?: string;
  url?: string;
  title: string;
  company: string;
  location: string;
  score: number | null;
  /** Someone you know at this company, e.g. "Sara Ahmed" or "Sara Ahmed and 2 others". */
  knows?: string;
}

/** A reminder about a message or an application with no answer. */
export interface DigestFollowUp {
  kind: 'message' | 'application';
  jobId: string | null;
  label: string;
  days: number;
  last: boolean;
}

export interface DigestInput {
  newJobs: number;
  newlyReady: DigestJob[];
  errors: string[];
  /** False when this run skipped the CV step, so "none good enough" wouldn't be true. */
  tailorRan: boolean;
  dashboardUrl?: string;
  followUps?: DigestFollowUp[];
  newLeads?: DigestLead[];
  newEvents?: DigestEvent[];
}

/** An upcoming developer meetup or tech event. */
export interface DigestEvent {
  title: string;
  url: string;
  startsOn: Date | null;
  dateText: string | null;
  city: string | null;
}

/** A UAE startup that just raised money. */
export interface DigestLead {
  company: string;
  amount: string | null;
  round: string | null;
  sector: string | null;
}

const MAX_JOBS = 15;
/** Telegram allows 4096 characters, and job links can be long. */
const MAX_LENGTH = 3800;
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const link = (href: string, text: string) => `<a href="${escapeHtml(href)}">${text}</a>`;

/** One job: the title opens the application page, "CV & letter" opens it in the dashboard. */
function jobLine(j: DigestJob, dashboardUrl?: string): string {
  const title = j.url ? link(j.url, escapeHtml(j.title)) : escapeHtml(j.title);
  const parts = [`${j.score === null ? '-' : `${j.score.toFixed(1)}/5`} – ${title} @ ${escapeHtml(j.company)}, ${escapeHtml(j.location)}`];
  if (j.knows) parts.push(`👥 You know ${escapeHtml(j.knows)}`);
  if (dashboardUrl && j.id) parts.push(link(`${dashboardUrl.replace(/\/$/, '')}/?job=${encodeURIComponent(j.id)}`, 'CV &amp; letter'));
  return parts.join(' · ');
}

/** The message sent after every run. */
function followUpLine(f: DigestFollowUp, dashboardUrl?: string): string {
  const text =
    f.kind === 'message'
      ? `No reply from ${escapeHtml(f.label)} after ${f.days} days. Send a short nudge.`
      : `Applied to ${escapeHtml(f.label)} ${f.days} days ago, no news. ${f.last ? 'If still nothing, mark it Ghosted.' : 'A polite check-in can help.'}`;
  const parts = [`• ${text}${f.last ? ' (last reminder)' : ''}`];
  if (dashboardUrl && f.jobId) parts.push(link(`${dashboardUrl.replace(/\/$/, '')}/?job=${encodeURIComponent(f.jobId)}`, 'Open'));
  return parts.join(' · ');
}

function leadLine(l: DigestLead): string {
  const money = [l.amount, l.round].filter(Boolean).join(' ');
  const details = [money && `raised ${money}`, l.sector].filter(Boolean).join(', ');
  return `• ${escapeHtml(l.company)}${details ? ` (${escapeHtml(details)})` : ''}`;
}

function eventLine(e: DigestEvent): string {
  const when = e.dateText ?? (e.startsOn ? e.startsOn.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'date: check the link');
  return `• ${link(e.url, escapeHtml(e.title))} · ${escapeHtml([when, e.city].filter(Boolean).join(', '))}`;
}

export function buildDigest({ newJobs, newlyReady, errors, tailorRan, dashboardUrl, followUps = [], newLeads = [], newEvents = [] }: DigestInput): string {
  const waiting = errors.some((e) => /quota/i.test(e));
  const otherProblems = errors.filter((e) => !/quota/i.test(e)).length;

  const lines: string[] = [];
  if (!newlyReady.length) {
    const found = newJobs === 0 ? 'no new jobs' : `${newJobs} new ${newJobs === 1 ? 'job' : 'jobs'}`;
    const outcome = errors.length || !tailorRan ? 'no new CVs' : newJobs === 0 ? '' : 'none good enough for a CV';
    lines.push(`✅ Run finished: ${[found, outcome].filter(Boolean).join(', ')}`);
  } else {
    lines.push(`🎯 <b>${newlyReady.length} new ${newlyReady.length === 1 ? 'job' : 'jobs'} ready</b>`);
    lines.push('Tap a title to apply. Tap "CV &amp; letter" to get them ready first.', '');
    let shown = 0;
    for (const j of newlyReady.slice(0, MAX_JOBS)) {
      const line = jobLine(j, dashboardUrl);
      if (lines.join('\n').length + line.length > MAX_LENGTH) break;
      lines.push(line);
      shown += 1;
    }
    if (newlyReady.length > shown) lines.push(`…and ${newlyReady.length - shown} more in the dashboard`);
  }
  if (followUps.length) {
    lines.push('', `⏰ <b>${followUps.length} follow-up${followUps.length === 1 ? '' : 's'}</b>`);
    for (const f of followUps) {
      const line = followUpLine(f, dashboardUrl);
      if (lines.join('\n').length + line.length > MAX_LENGTH) break;
      lines.push(line);
    }
  }
  if (newLeads.length) {
    lines.push('', `🚀 <b>${newLeads.length} UAE ${newLeads.length === 1 ? 'startup' : 'startups'} just raised money</b>`, 'They may be hiring before posting jobs.');
    for (const l of newLeads.slice(0, 8)) lines.push(leadLine(l));
    if (dashboardUrl) lines.push(link(`${dashboardUrl.replace(/\/$/, '')}/?tab=leads`, 'See leads and draft a note'));
  }
  if (newEvents.length) {
    lines.push('', `📅 <b>Tech meetups coming up</b>`, 'Meeting people in person is the fastest way to a referral.');
    for (const e of newEvents.slice(0, 8)) {
      const line = eventLine(e);
      if (lines.join('\n').length + line.length > MAX_LENGTH) break;
      lines.push(line);
    }
  }
  if (waiting) lines.push('⏳ The AI free limit ran out, so some jobs will finish after it resets.');
  if (otherProblems) lines.push(`⚠️ ${otherProblems} ${otherProblems === 1 ? 'problem' : 'problems'} in this run. See the run page on GitHub.`);
  if (dashboardUrl) lines.push('', `<a href="${escapeHtml(dashboardUrl)}">Open dashboard</a>`);
  return lines.join('\n');
}

/** Never throws: a failed message must not fail the daily run. The token stays out of the logs. */
export async function sendTelegram(text: string): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { description?: string };
      console.error(`Telegram message failed: HTTP ${res.status} ${body.description ?? ''}`);
    }
    return res.ok;
  } catch {
    console.error('Telegram message failed: could not reach Telegram');
    return false;
  }
}

/** The digest as plain text for ntfy: links become their text, tags go away. */
export function digestToPlain(html: string): string {
  return html
    .replace(/<a href="[^"]*">([^<]*)<\/a>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface NtfyMessage {
  title: string;
  message: string;
  click?: string;
  actions?: { label: string; url: string }[];
  priority?: number;
}

/**
 * ntfy messages for a run: one per new job (tap = the job post; buttons
 * "Apply" and "CV & letter"), then the summary. ntfy shows ~30 lines,
 * so each job gets its own message instead of one long list.
 */
const NTFY_MAX_JOBS = 8;

export function ntfyMessages(input: DigestInput): NtfyMessage[] {
  const dash = input.dashboardUrl?.replace(/\/$/, '');
  const out: NtfyMessage[] = [];
  for (const j of input.newlyReady.slice(0, NTFY_MAX_JOBS)) {
    const actions: { label: string; url: string }[] = [];
    if (j.url) actions.push({ label: 'Apply', url: j.url });
    if (dash && j.id) actions.push({ label: 'CV & letter', url: `${dash}/?job=${encodeURIComponent(j.id)}` });
    out.push({
      title: `${j.score === null ? '' : `${j.score.toFixed(1)}/5 · `}${j.title}`.slice(0, 200),
      message: [`${j.company}, ${j.location}`, j.knows ? `You know ${j.knows}` : ''].filter(Boolean).join('\n'),
      click: dash && j.id ? `${dash}/?job=${encodeURIComponent(j.id)}` : j.url,
      actions,
      priority: j.score !== null && j.score >= 4 ? 4 : 3,
    });
  }
  const summary = digestToPlain(buildDigest(input))
    // The jobs already came as their own messages above.
    .split('\n')
    .filter((l) => !input.newlyReady.slice(0, NTFY_MAX_JOBS).some((j) => l.includes(j.title) && l.includes(j.company)))
    .join('\n')
    .replace(/Tap a title to apply\. Tap "CV & letter" to get them ready first\.\n?/, 'Each job above has Apply and CV & letter buttons.\n');
  out.push({ title: 'Job Hunter', message: summary.slice(0, 3500), click: dash, priority: 2 });
  return out;
}

/** Never throws, like sendTelegram. NTFY_URL is the full topic address (private). */
export async function sendNtfy(messages: NtfyMessage[]): Promise<boolean> {
  const url = process.env.NTFY_URL;
  if (!url) return false;
  const base = url.replace(/\/[^/]+\/?$/, '');
  const topic = url.replace(/\/$/, '').split('/').pop();
  let ok = true;
  for (const m of messages) {
    try {
      const res = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic,
          title: m.title,
          message: m.message || ' ',
          click: m.click,
          priority: m.priority,
          actions: m.actions?.map((a) => ({ action: 'view', label: a.label, url: a.url, clear: false })),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        ok = false;
        console.error(`ntfy message failed: HTTP ${res.status}`);
      }
    } catch {
      ok = false;
      console.error('ntfy message failed: could not reach ntfy');
    }
    // ntfy.sh limits bursts; a short gap keeps every message.
    await new Promise((r) => setTimeout(r, 1500));
  }
  return ok;
}
