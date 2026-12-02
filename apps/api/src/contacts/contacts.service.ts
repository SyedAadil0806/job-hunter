import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { companyKey } from './company-key';
import { parseLinkedInConnections } from './linkedin-csv';

/** What a job card shows about someone you know there. */
export const contactSummary = {
  id: true,
  firstName: true,
  lastName: true,
  position: true,
  linkedinUrl: true,
  howKnown: true,
  companyKey: true,
} satisfies Prisma.ContactSelect;
export type ContactSummary = Prisma.ContactGetPayload<{ select: typeof contactSummary }>;

export interface ContactInput {
  firstName: string;
  lastName?: string;
  company: string;
  position?: string;
  linkedinUrl?: string;
  email?: string;
  howKnown?: string;
  notes?: string;
}

/** LinkedIn profile links without "www", tracking or a trailing slash, so re-imports match. */
const profileKey = (url: string | undefined) => {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return `linkedin:${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return undefined;
  }
};
const nameKey = (first: string, last: string | undefined, company: string) =>
  `name:${`${first} ${last ?? ''}`.trim().toLowerCase()}|${companyKey(company)}`;

const keyFor = (c: ContactInput) => profileKey(c.linkedinUrl) ?? nameKey(c.firstName, c.lastName, c.company);

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  list(q?: string) {
    const words = q?.trim();
    return this.prisma.contact.findMany({
      where: words
        ? {
            OR: [
              { firstName: { contains: words, mode: 'insensitive' } },
              { lastName: { contains: words, mode: 'insensitive' } },
              { company: { contains: words, mode: 'insensitive' } },
              { position: { contains: words, mode: 'insensitive' } },
            ],
          }
        : undefined,
      orderBy: [{ company: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
  }

  create(input: ContactInput) {
    return this.prisma.contact.create({
      data: { ...input, lastName: input.lastName ?? '', companyKey: companyKey(input.company), dedupeKey: keyFor(input), source: 'MANUAL' },
    });
  }

  async update(id: string, input: Partial<ContactInput>) {
    const data: Prisma.ContactUpdateInput = { ...input };
    if (input.company) data.companyKey = companyKey(input.company);
    try {
      return await this.prisma.contact.update({ where: { id }, data });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw new NotFoundException('Contact not found');
      throw e;
    }
  }

  async remove(id: string) {
    await this.prisma.contact.delete({ where: { id } }).catch(() => undefined);
    return { ok: true };
  }

  /**
   * Adds new connections and updates the company and title of known ones (people
   * change jobs). Your own notes and "how you know them" are never overwritten.
   */
  async importLinkedIn(csv: string) {
    let rows;
    try {
      rows = parseLinkedInConnections(csv);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const byKey = new Map(rows.map((r) => [keyFor(r), r]));
    const existing = await this.prisma.contact.findMany({
      where: { dedupeKey: { in: [...byKey.keys()] } },
      select: { id: true, dedupeKey: true, company: true, position: true, email: true },
    });
    const known = new Map(existing.map((c) => [c.dedupeKey, c]));

    const fresh = [...byKey.entries()].filter(([k]) => !known.has(k));
    await this.prisma.contact.createMany({
      data: fresh.map(([dedupeKey, r]) => ({
        dedupeKey,
        firstName: r.firstName.slice(0, 100),
        lastName: r.lastName.slice(0, 100),
        company: r.company.slice(0, 200),
        companyKey: companyKey(r.company),
        position: r.position?.slice(0, 200),
        linkedinUrl: r.linkedinUrl?.slice(0, 300),
        email: r.email?.slice(0, 200),
        connectedOn: r.connectedOn,
        source: 'LINKEDIN',
      })),
      skipDuplicates: true,
    });

    let updated = 0;
    for (const c of existing) {
      const r = byKey.get(c.dedupeKey)!;
      const changed = r.company !== c.company || (r.position ?? null) !== c.position || (r.email !== undefined && r.email !== c.email);
      if (!changed) continue;
      await this.prisma.contact.update({
        where: { id: c.id },
        data: { company: r.company, companyKey: companyKey(r.company), position: r.position ?? null, email: r.email ?? c.email },
      });
      updated += 1;
    }
    return { read: rows.length, added: fresh.length, updated };
  }

  /** People you know at each of these companies, keyed by companyKey. */
  async atCompanies(companies: string[]): Promise<Map<string, ContactSummary[]>> {
    const keys = [...new Set(companies.map(companyKey).filter(Boolean))];
    const map = new Map<string, ContactSummary[]>();
    if (!keys.length) return map;
    const contacts = await this.prisma.contact.findMany({
      where: { companyKey: { in: keys } },
      select: contactSummary,
      orderBy: { firstName: 'asc' },
    });
    for (const c of contacts) map.set(c.companyKey, [...(map.get(c.companyKey) ?? []), c]);
    return map;
  }
}
