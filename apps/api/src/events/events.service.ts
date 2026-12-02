import { Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { SearchConfig } from '../config/search-config.schema';
import { urlKey } from '../jobs/url-key';
import { PrismaService } from '../prisma/prisma.service';
import { numberedResults, searxngBase, SearxResult, searxSearch } from '../sources/searxng.client';
import { dropReason, EVENTS_JSON_SCHEMA, EVENTS_SYSTEM, EventsSchema, keepEvent, parseDay } from './event-extract';

/** Events are planned weeks ahead: search once a week, or again the next day if nothing was found. */
const RUN_EVERY_DAYS = 6.5;
const RETRY_EMPTY_AFTER_HOURS = 20;
const SEARCHES_PER_WEEK = 3;
const MAX_RESULTS_FOR_AI = 30;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface NewEvent {
  title: string;
  url: string;
  startsOn: Date | null;
  dateText: string | null;
  city: string | null;
}

/**
 * Finds UAE developer meetups and tech events through SearXNG. Only search titles and
 * snippets are read: event pages are never opened, since sites like Meetup and
 * Eventbrite don't allow automated reading.
 */
@Injectable()
export class EventsService {
  private readonly log = new Logger(EventsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  async skipReason(now = new Date()): Promise<string | null> {
    if (!searxngBase()) return 'SearXNG is not set up';
    if (!this.ai.isEnabled()) return this.ai.disabledReason();
    const [found, tried] = await Promise.all([
      this.prisma.pipelineRun.findFirst({
        where: { eventsFound: { gt: 0 }, startedAt: { gte: new Date(now.getTime() - RUN_EVERY_DAYS * 8.64e7) } },
        select: { id: true },
      }),
      this.prisma.pipelineRun.findFirst({
        where: { eventsFound: { not: null }, startedAt: { gte: new Date(now.getTime() - RETRY_EMPTY_AFTER_HOURS * 3.6e6) } },
        select: { id: true },
      }),
    ]);
    if (found) return 'already found events this week';
    return tried ? 'already searched today' : null;
  }

  async findNew(config: SearchConfig, now = new Date()): Promise<NewEvent[]> {
    const base = searxngBase()!;
    const queries = config.eventQueries;
    if (!queries.length) return [];
    const week = Math.floor(now.getTime() / 6.048e8);
    const picked = Array.from({ length: Math.min(SEARCHES_PER_WEEK, queries.length) }, (_, i) => queries[(week * SEARCHES_PER_WEEK + i) % queries.length]);

    const byKey = new Map<string, SearxResult>();
    for (const [i, q] of picked.entries()) {
      if (i > 0) await sleep(4_000);
      for (const r of await searxSearch(base, q)) {
        const key = urlKey(r.url);
        if (key && !byKey.has(key)) byKey.set(key, r);
      }
    }
    // Don't spend the AI on events we already sent.
    const known = new Set(
      (await this.prisma.techEvent.findMany({ where: { urlKey: { in: [...byKey.keys()] } }, select: { urlKey: true } })).map((e) => e.urlKey),
    );
    const fresh = [...byKey.entries()].filter(([k]) => !known.has(k)).slice(0, MAX_RESULTS_FOR_AI);
    if (!fresh.length) return [];

    const batch = fresh.map(([, r]) => r);
    const { events } = await this.ai.structured({
      task: 'score',
      system: EVENTS_SYSTEM,
      prompt: `<results>\n${numberedResults(batch)}\n</results>\n\nList the upcoming tech events for developers in the UAE.`,
      name: 'tech_events',
      description: 'Upcoming developer events in the UAE, found in the search results.',
      schema: EVENTS_JSON_SCHEMA,
      validator: EventsSchema,
      maxTokens: 4000,
    });

    const added: NewEvent[] = [];
    const usedKeys = new Set<string>();
    for (const item of events.filter((e) => keepEvent(e, batch.length, now))) {
      const [key, source] = fresh[item.index];
      if (usedKeys.has(key)) continue; // the AI listed one result twice
      usedKeys.add(key);
      const row = await this.prisma.techEvent.create({
        data: {
          title: item.title.slice(0, 200),
          urlKey: key,
          url: source.url!.slice(0, 1000), // from the search result, never from the AI
          startsOn: parseDay(item.date),
          dateText: item.dateText?.slice(0, 80),
          city: item.city?.slice(0, 80),
          summary: item.summary.slice(0, 300),
        },
        select: { title: true, url: true, startsOn: true, dateText: true, city: true },
      });
      added.push(row);
    }
    added.sort((a, b) => (a.startsOn?.getTime() ?? Infinity) - (b.startsOn?.getTime() ?? Infinity));
    const dropped = new Map<string, number>();
    for (const e of events) {
      const why = dropReason(e, batch.length, now);
      if (why) dropped.set(why, (dropped.get(why) ?? 0) + 1);
    }
    const why = [...dropped].map(([reason, n]) => `${n} ${reason}`).join(', ');
    this.log.log(`events: ${batch.length} new results read, ${events.length} events, ${added.length} kept${why ? ` (dropped: ${why})` : ''}`);
    return added;
  }
}
