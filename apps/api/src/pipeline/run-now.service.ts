import { BadGatewayException, ConflictException, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { USER_AGENT } from '../sources/http';

const WORKFLOW = 'daily-job-hunt.yml';
const ACTIVE = ['queued', 'in_progress', 'waiting', 'requested', 'pending'];
/** A request older than this with no finish is treated as stuck, so the button works again. */
export const STUCK_AFTER_MS = 4 * 60 * 60 * 1000;

/**
 * Starts a run from the dashboard. Two ways, picked with RUN_NOW_TARGET:
 * - "github" (default): starts the GitHub Actions workflow. The API holds the GitHub key,
 *   so it never reaches the browser. The key only needs Actions access to this repo.
 * - "homelab": saves a RunRequest row and, if RUN_NOW_NTFY_URL is set, sends a short "run"
 *   message to that private ntfy topic. The homelab watches the topic (free, no database
 *   wake-ups) and then runs the request, so nothing on the homelab is opened to the internet.
 */
@Injectable()
export class RunNowService {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private get target(): 'github' | 'homelab' {
    return process.env.RUN_NOW_TARGET?.trim().toLowerCase() === 'homelab' ? 'homelab' : 'github';
  }

  private get repo() {
    return process.env.GITHUB_REPO?.trim();
  }

  private get key() {
    return process.env.GITHUB_DISPATCH_TOKEN?.trim();
  }

  private github(path: string, init: RequestInit = {}) {
    return fetch(`https://api.github.com/repos/${this.repo}/actions/workflows/${WORKFLOW}${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.key}`,
        'User-Agent': USER_AGENT,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(15_000),
    });
  }

  private async isRunning(): Promise<boolean> {
    if (this.target === 'homelab') {
      const open = await this.prisma!.runRequest.count({
        where: { finishedAt: null, requestedAt: { gt: new Date(Date.now() - STUCK_AFTER_MS) } },
      });
      return open > 0;
    }
    const res = await this.github('/runs?per_page=1');
    if (!res.ok) throw new BadGatewayException(`GitHub refused the request (${res.status}). Check GITHUB_DISPATCH_TOKEN on Render.`);
    const data = (await res.json()) as { workflow_runs?: { status: string }[] };
    return ACTIVE.includes(data.workflow_runs?.[0]?.status ?? '');
  }

  private get enabled(): boolean {
    return this.target === 'homelab' ? Boolean(this.prisma) : Boolean(this.repo && this.key);
  }

  /** Wakes the homelab. If this fails, the request still waits in the database for the next check. */
  private async pingHomelab() {
    const url = process.env.RUN_NOW_NTFY_URL?.trim();
    if (!url) return;
    try {
      await fetch(url, { method: 'POST', body: 'run', headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10_000) });
    } catch {
      // The nightly run or the next slow check picks it up.
    }
  }

  async status(): Promise<{ enabled: boolean; running: boolean }> {
    if (!this.enabled) return { enabled: false, running: false };
    return { enabled: true, running: await this.isRunning() };
  }

  async start(): Promise<{ started: true }> {
    if (!this.enabled) throw new ServiceUnavailableException('Run now is not set up. Add GITHUB_REPO and GITHUB_DISPATCH_TOKEN on Render, or set RUN_NOW_TARGET=homelab.');
    // A second run would only repeat the same searches and use up the free limits.
    if (await this.isRunning()) throw new ConflictException('A run is already going.');
    if (this.target === 'homelab') {
      await this.prisma!.runRequest.create({ data: { source: 'dashboard' } });
      await this.pingHomelab();
      return { started: true };
    }
    const res = await this.github('/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
    if (!res.ok) throw new BadGatewayException(`GitHub refused the request (${res.status}). Check GITHUB_DISPATCH_TOKEN on Render.`);
    return { started: true };
  }
}
