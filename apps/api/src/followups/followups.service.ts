import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { afterReminder, daysSince, RULES } from './follow-up.rules';

/** One reminder line for the Telegram message. */
export interface FollowUpItem {
  kind: 'message' | 'application';
  id: string;
  jobId: string | null;
  /** e.g. "Sara Ahmed (Acme)" or "Junior React Developer @ Acme" */
  label: string;
  days: number;
  remindedCount: number;
  /** True when this is the last reminder for it. */
  last: boolean;
}

@Injectable()
export class FollowUpsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Messages and applications whose reminder date has come. */
  async due(now = new Date()): Promise<FollowUpItem[]> {
    const [messages, applications] = await Promise.all([
      this.prisma.outreach.findMany({
        where: { status: 'SENT', followUpAt: { lte: now } },
        include: { contact: { select: { firstName: true, lastName: true } }, job: { select: { company: true } }, lead: { select: { company: true } } },
        orderBy: { followUpAt: 'asc' },
        take: 10,
      }),
      this.prisma.application.findMany({
        where: {
          status: 'APPLIED',
          remindedCount: { lt: RULES.application.maxReminders },
          OR: [
            { followUpAt: { lte: now } },
            // Applications made before reminders existed have no date yet.
            { followUpAt: null, remindedCount: 0, appliedAt: { lte: new Date(now.getTime() - RULES.application.firstAfterDays * 8.64e7) } },
          ],
        },
        include: { job: { select: { title: true, company: true } } },
        orderBy: { appliedAt: 'asc' },
        take: 10,
      }),
    ]);

    return [
      ...messages.map((m) => {
        const company = m.job?.company ?? m.lead?.company;
        const label = m.contact
          ? `${`${m.contact.firstName} ${m.contact.lastName}`.trim()}${company ? ` (${company})` : ''}`
          : `the person you messaged${company ? ` at ${company}` : ''}`;
        return {
          kind: 'message' as const,
          id: m.id,
          jobId: m.jobId,
          label,
          days: daysSince(m.sentAt ?? m.createdAt, now),
          remindedCount: m.remindedCount,
          last: m.remindedCount + 1 >= RULES.message.maxReminders,
        };
      }),
      ...applications.map((a) => ({
        kind: 'application' as const,
        id: a.id,
        jobId: a.jobId,
        label: `${a.job.title} @ ${a.job.company}`,
        days: daysSince(a.appliedAt, now),
        remindedCount: a.remindedCount,
        last: a.remindedCount + 1 >= RULES.application.maxReminders,
      })),
    ];
  }

  /** Called only after the reminders reached Telegram, so none is lost or sent twice. */
  async markReminded(items: FollowUpItem[], now = new Date()) {
    for (const item of items) {
      const next = afterReminder(item.kind, item.remindedCount, now);
      const data = { remindedCount: next.remindedCount, followUpAt: next.followUpAt };
      if (item.kind === 'message') await this.prisma.outreach.update({ where: { id: item.id }, data });
      else await this.prisma.application.update({ where: { id: item.id }, data });
    }
  }
}
