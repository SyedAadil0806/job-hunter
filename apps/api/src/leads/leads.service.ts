import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LeadStatus, Prisma } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { SearchConfig } from '../config/search-config.schema';
import { companyKey } from '../contacts/company-key';
import { PrismaService } from '../prisma/prisma.service';
import { numberedResults, searxngBase, SearxResult, searxSearch } from '../sources/searxng.client';
import { keepLead, LEADS_JSON_SCHEMA, LEADS_SYSTEM, LeadsSchema } from './lead-extract';

/** Funding news changes slowly: search once a day, with a few searches. */
const RUN_EVERY_HOURS = 20;
const SEARCHES_PER_DAY = 3;
const MAX_RESULTS_FOR_AI = 30;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type NewLead = Prisma.StartupLeadGetPayload<{ select: { id: true; company: true; amount: true; round: true; sector: true } }>;

@Injectable()
export class LeadsService {
  private readonly log = new Logger(LeadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  /** Why this step can't run now, or null when it can. */
  async skipReason(now = new Date()): Promise<string | null> {
    if (!searxngBase()) return 'SearXNG is not set up';
    if (!this.ai.isEnabled()) return this.ai.disabledReason();
    const recent = await this.prisma.pipelineRun.findFirst({
      where: { leadsFound: { not: null }, startedAt: { gte: new Date(now.getTime() - RUN_EVERY_HOURS * 3.6e6) } },
      select: { id: true },
    });
    return recent ? 'already searched today' : null;
  }

  /** Searches the news, lets the AI pick out funding announcements, and stores new UAE leads. */
  async findNew(config: SearchConfig): Promise<NewLead[]> {
    const base = searxngBase()!;
    const queries = config.leadQueries;
    if (!queries.length) return [];
    const today = Math.floor(Date.now() / 8.64e7);
    const picked = Array.from({ length: Math.min(SEARCHES_PER_DAY, queries.length) }, (_, i) => queries[(today * SEARCHES_PER_DAY + i) % queries.length]);

    const seen = new Set<string>();
    const results: SearxResult[] = [];
    for (const [i, q] of picked.entries()) {
      if (i > 0) await sleep(4_000);
      for (const r of await searxSearch(base, q)) {
        if (seen.has(r.url!)) continue;
        seen.add(r.url!);
        results.push(r);
      }
    }
    const batch = results.slice(0, MAX_RESULTS_FOR_AI);
    if (!batch.length) return [];

    const { leads } = await this.ai.structured({
      task: 'score',
      system: LEADS_SYSTEM,
      prompt: `<results>\n${numberedResults(batch)}\n</results>\n\nList the startup funding announcements.`,
      name: 'startup_leads',
      description: 'Startups that just raised money, found in the search results.',
      schema: LEADS_JSON_SCHEMA,
      validator: LeadsSchema,
      maxTokens: 4000,
    });

    const added: NewLead[] = [];
    for (const item of leads.filter((l) => keepLead(l, batch.length))) {
      const key = companyKey(item.company);
      if (!key) continue;
      const source = batch[item.index]; // the link comes from the search result, never from the AI
      try {
        added.push(
          await this.prisma.startupLead.create({
            data: {
              company: item.company.slice(0, 200),
              companyKey: key,
              amount: item.amount?.slice(0, 50),
              round: item.round?.slice(0, 50),
              sector: item.sector?.slice(0, 100),
              location: item.location?.slice(0, 100),
              summary: item.summary.slice(0, 500),
              sourceTitle: (source.title ?? item.company).slice(0, 300),
              sourceUrl: source.url!.slice(0, 1000),
            },
            select: { id: true, company: true, amount: true, round: true, sector: true },
          }),
        );
      } catch (e) {
        // P2002: we already have this company. That's normal.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }
    this.log.log(`leads: ${batch.length} results read, ${leads.length} announcements, ${added.length} new UAE leads`);
    return added;
  }

  list(status?: LeadStatus) {
    return this.prisma.startupLead.findMany({
      where: { status: status ?? { in: ['NEW', 'CONTACTED'] } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { _count: { select: { outreaches: true } } },
    });
  }

  async setStatus(id: string, status: LeadStatus) {
    try {
      return await this.prisma.startupLead.update({ where: { id }, data: { status } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw new NotFoundException('Lead not found');
      throw e;
    }
  }
}
