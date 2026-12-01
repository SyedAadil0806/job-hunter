import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { USER_AGENT } from '../sources/http';
import { judgePage, LinkState } from './liveness.rules';

export type { LinkState } from './liveness.rules';

export const UNVERIFIED_FLAG = "Couldn't confirm this job is still open. Check the link before applying.";

/** Kept for callers and tests that only need the state. */
export function classifyPage(status: number, finalUrl: string, html: string, requestedUrl = finalUrl): LinkState {
  return judgePage(status, requestedUrl, finalUrl, html).state;
}

async function checkLink(url: string): Promise<LinkState> {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: AbortSignal.timeout(8_000),
    });
    return classifyPage(res.status, res.url, await res.text(), url);
  } catch {
    return 'unknown';
  }
}

/** Dated jobs are judged by when they were posted. Undated ones by when we first found them. */
export function ageReason(
  job: { postedAt: Date | null; createdAt: Date },
  limits: { maxJobAgeDays: number; maxUndatedAgeDays: number },
  now = Date.now(),
): string | null {
  const days = (now - (job.postedAt ?? job.createdAt).getTime()) / 8.64e7;
  if (job.postedAt) return days > limits.maxJobAgeDays ? `posted more than ${limits.maxJobAgeDays} days ago` : null;
  return days > limits.maxUndatedAgeDays ? `no posting date, found more than ${limits.maxUndatedAgeDays} days ago` : null;
}

const MAX_CHECKS_PER_RUN = 100;
const AT_ONCE = 5;

@Injectable()
export class LivenessService {
  private readonly log = new Logger(LivenessService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Removes jobs that are closed or too old. Returns the ids that were checked, by result. */
  async removeDeadJobs(limits: { maxJobAgeDays: number; maxUndatedAgeDays: number }) {
    const jobs = await this.prisma.job.findMany({
      where: { status: { in: ['NEW', 'SCORED', 'READY'] } },
      orderBy: [{ score: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
      take: MAX_CHECKS_PER_RUN,
      select: { id: true, url: true, postedAt: true, createdAt: true },
    });
    const remove = (id: string, filterReason: string) =>
      this.prisma.job.update({ where: { id }, data: { status: 'FILTERED', filterReason } });

    const result = { closed: 0, expired: 0, open: [] as string[], unknown: [] as string[] };
    for (let i = 0; i < jobs.length; i += AT_ONCE) {
      await Promise.all(
        jobs.slice(i, i + AT_ONCE).map(async (job) => {
          const tooOld = ageReason(job, limits);
          if (tooOld) {
            await remove(job.id, tooOld);
            result.expired += 1;
            return;
          }
          const state = await checkLink(job.url);
          if (state === 'closed') {
            await remove(job.id, 'job is no longer open');
            result.closed += 1;
          } else {
            result[state].push(job.id);
          }
        }),
      );
    }
    this.log.log(`links: ${result.open.length} open, ${result.closed} closed, ${result.expired} too old, ${result.unknown.length} unconfirmed`);
    return result;
  }

  /** Adds or removes the warning shown on the job card. Runs after scoring, which rewrites redFlags. */
  async updateWarnings(checked: { open: string[]; unknown: string[] }) {
    const unknown = new Set(checked.unknown);
    const jobs = await this.prisma.job.findMany({
      where: { id: { in: [...checked.open, ...checked.unknown] }, status: { in: ['SCORED', 'READY'] } },
      select: { id: true, redFlags: true },
    });
    for (const job of jobs) {
      const others = job.redFlags.filter((f) => f !== UNVERIFIED_FLAG);
      const wanted = unknown.has(job.id) ? [...others, UNVERIFIED_FLAG] : others;
      if (wanted.length !== job.redFlags.length) {
        await this.prisma.job.update({ where: { id: job.id }, data: { redFlags: wanted } });
      }
    }
  }
}
