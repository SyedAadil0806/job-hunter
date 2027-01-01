import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { claim, finish } from './run-requests';
import { RunNowService } from './run-now.service';

type Row = { id: string; requestedAt: Date; source: string; startedAt: Date | null; finishedAt: Date | null; ok: boolean | null };

/** A tiny in-memory stand-in for prisma.runRequest, enough for these rules. */
function fakePrisma(rows: Row[] = []) {
  let n = rows.length;
  const match = (r: Row, w: any): boolean =>
    Object.entries(w ?? {}).every(([k, v]: [string, any]) => {
      const val = (r as any)[k];
      if (v === null) return val === null;
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        if ('not' in v) return v.not === null ? val !== null : val !== v.not;
        if ('lt' in v) return val !== null && val < v.lt;
        if ('gt' in v) return val !== null && val > v.gt;
      }
      return val === v;
    });
  const runRequest = {
    count: async ({ where }: any) => rows.filter((r) => match(r, where)).length,
    create: async ({ data }: any) => {
      const r: Row = { id: `r${++n}`, requestedAt: new Date(), source: 'dashboard', startedAt: null, finishedAt: null, ok: null, ...data };
      rows.push(r);
      return r;
    },
    findFirst: async ({ where }: any) => rows.filter((r) => match(r, where)).sort((a, b) => +a.requestedAt - +b.requestedAt)[0] ?? null,
    updateMany: async ({ where, data }: any) => {
      const hit = rows.filter((r) => match(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
    update: async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id)!, data),
  };
  return { rows, prisma: { runRequest } as any };
}

const envBackup = { ...process.env };
afterEach(() => {
  process.env = { ...envBackup };
});

test('Run now in homelab mode saves a request and refuses a second one', async () => {
  process.env.RUN_NOW_TARGET = 'homelab';
  const { rows, prisma } = fakePrisma();
  const svc = new RunNowService(prisma);
  assert.deepEqual(await svc.status(), { enabled: true, running: false });
  const pings: string[] = [];
  const realFetch = globalThis.fetch;
  process.env.RUN_NOW_NTFY_URL = 'https://ntfy.sh/secret-topic';
  globalThis.fetch = (async (url: any, init?: any) => {
    pings.push(`${init?.method} ${url} ${init?.body}`);
    return new Response('{}');
  }) as typeof fetch;
  try {
    assert.deepEqual(await svc.start(), { started: true });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(rows.length, 1);
  assert.deepEqual(pings, ['POST https://ntfy.sh/secret-topic run']);
  assert.deepEqual(await svc.status(), { enabled: true, running: true });
  await assert.rejects(svc.start(), /already going/);
});

test('the homelab claims a dashboard request once, then finishes it', async () => {
  const { rows, prisma } = fakePrisma([{ id: 'a', requestedAt: new Date(), source: 'dashboard', startedAt: null, finishedAt: null, ok: null }]);
  assert.equal(await claim(prisma, false), 'a');
  assert.equal(await claim(prisma, false), null);
  await finish(prisma, 'a', true);
  assert.equal(rows[0].ok, true);
  assert.ok(rows[0].finishedAt);
});

test('nightly run makes its own request but not while another run is going', async () => {
  const { rows, prisma } = fakePrisma();
  const id = await claim(prisma, true);
  assert.ok(id);
  assert.equal(rows[0].source, 'nightly');
  assert.equal(await claim(prisma, true), null);
});

test('a request stuck for hours is closed so Run now works again', async () => {
  const old = new Date(Date.now() - 5 * 60 * 60 * 1000);
  const { rows, prisma } = fakePrisma([{ id: 'old', requestedAt: old, source: 'dashboard', startedAt: old, finishedAt: null, ok: null }]);
  assert.equal(await claim(prisma, false), null);
  assert.equal(rows[0].ok, false);
  assert.ok(rows[0].finishedAt);
});
