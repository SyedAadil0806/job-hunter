import { PrismaClient } from '@prisma/client';
import { STUCK_AFTER_MS } from './run-now.service';

/**
 * Used by the homelab (deploy/homelab/run.sh), never by the API:
 *   node dist/pipeline/run-requests.js claim            -> takes the oldest open dashboard request
 *   node dist/pipeline/run-requests.js claim --nightly  -> adds a nightly request and takes it
 *   node dist/pipeline/run-requests.js finish <id> ok|failed
 * "claim" prints the request id and exits 0, or exits 3 when there is nothing to run.
 */
export const NOTHING_TO_RUN = 3;

export async function claim(prisma: PrismaClient, nightly: boolean, now = new Date()): Promise<string | null> {
  const stuckBefore = new Date(now.getTime() - STUCK_AFTER_MS);
  // Requests left open by a crashed run would block Run now forever.
  await prisma.runRequest.updateMany({
    where: { finishedAt: null, requestedAt: { lt: stuckBefore } },
    data: { finishedAt: now, ok: false },
  });
  if (nightly) {
    const running = await prisma.runRequest.count({ where: { finishedAt: null, startedAt: { not: null } } });
    if (running) return null;
    const r = await prisma.runRequest.create({ data: { source: 'nightly', startedAt: now } });
    return r.id;
  }
  const open = await prisma.runRequest.findFirst({
    where: { startedAt: null, finishedAt: null },
    orderBy: { requestedAt: 'asc' },
  });
  if (!open) return null;
  // Only one claimer wins, even if two checks overlap.
  const won = await prisma.runRequest.updateMany({ where: { id: open.id, startedAt: null }, data: { startedAt: now } });
  return won.count ? open.id : null;
}

export async function finish(prisma: PrismaClient, id: string, ok: boolean, now = new Date()): Promise<void> {
  await prisma.runRequest.update({ where: { id }, data: { finishedAt: now, ok } });
  // A dashboard click made during this run is already covered by it.
  await prisma.runRequest.updateMany({
    where: { startedAt: null, finishedAt: null, requestedAt: { lt: now } },
    data: { startedAt: now, finishedAt: now, ok },
  });
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const prisma = new PrismaClient();
  try {
    if (cmd === 'claim') {
      const id = await claim(prisma, args.includes('--nightly'));
      if (!id) process.exit(NOTHING_TO_RUN);
      console.log(id);
    } else if (cmd === 'finish' && args[0]) {
      await finish(prisma, args[0], args[1] === 'ok');
    } else {
      console.error('usage: run-requests claim [--nightly] | finish <id> ok|failed');
      process.exit(2);
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
