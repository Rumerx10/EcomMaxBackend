import { randomBytes, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createApp, createPlatformAdmin, platformClient } from './helpers.js';

interface Member {
  id: string;
  name: string;
  archived: boolean;
  spent: string;
  returned: string;
  balance: string;
  entries: number;
  lastEntryOn: string | null;
}

interface Entry {
  id: string;
  kind: 'COST' | 'RETURN';
  title: string;
  category: string | null;
  amount: string;
  date: string;
  member: { id: string; name: string };
  recordedBy: { id: string; name: string } | null;
}

interface Summary {
  totals: {
    cost: string;
    returned: string;
    outstanding: string;
    costs: number;
    returns: number;
    thisMonthCost: string;
  };
  categories: { category: string; amount: string; entries: number }[];
  months: { month: string; cost: string; returned: string }[];
}

// Names are unique per run, so the checks don't depend on what other tests wrote.
const unique = (name: string) => `${name} ${randomBytes(3).toString('hex')}`;

describe('Platform books: members, costs and returns (e2e)', () => {
  let app: NestExpressApplication;
  let admin: Awaited<ReturnType<typeof createPlatformAdmin>>;
  let platform: ReturnType<typeof platformClient>;

  beforeAll(async () => {
    const created = await createApp();
    app = created.app;
    admin = await createPlatformAdmin(app, created.prisma);
    platform = platformClient(app, admin.token);
  });

  afterAll(async () => {
    await app.close();
  });

  const addMember = async (name = unique('Partner')) =>
    (await platform.post('/members').send({ name }).expect(201)).body as Member;

  const memberById = async (id: string) =>
    ((await platform.get('/members').expect(200)).body as Member[]).find(
      (member) => member.id === id,
    );

  const addEntry = async (body: Record<string, unknown>) =>
    (await platform.post('/ledger').send(body).expect(201)).body as Entry;

  it('is for superadmins only', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/v1/platform/ledger').expect(401);
    await request(server).get('/api/v1/platform/ledger/summary').expect(401);
    await request(server).get('/api/v1/platform/members').expect(401);
  });

  describe('members', () => {
    it('adds a member with empty totals and refuses a name that is taken, in any case', async () => {
      const name = unique('Rume');
      const member = await addMember(name);
      expect(member).toMatchObject({
        name,
        archived: false,
        spent: '0.00',
        returned: '0.00',
        balance: '0.00',
        entries: 0,
        lastEntryOn: null,
      });
      await platform
        .post('/members')
        .send({ name: name.toUpperCase() })
        .expect(409);
      await platform.post('/members').send({ name: '   ' }).expect(400);
    });

    it('deletes a member without entries and archives one with entries', async () => {
      const empty = await addMember();
      await platform.delete(`/members/${empty.id}`).expect(204);
      expect(await memberById(empty.id)).toBeUndefined();

      const busy = await addMember();
      await addEntry({
        title: 'Domain',
        category: unique('Domain'),
        amount: 1200,
        date: '2026-03-01',
        memberId: busy.id,
      });
      await platform.delete(`/members/${busy.id}`).expect(409);
      const archived = await platform
        .patch(`/members/${busy.id}`)
        .send({ archived: true })
        .expect(200);
      expect(archived.body).toMatchObject({ archived: true, entries: 1 });
    });
  });

  describe('entries', () => {
    it('writes down costs and returns, and adds them up for the member', async () => {
      const member = await addMember();
      const cost = await addEntry({
        title: '  Railway   server, November ',
        category: unique('Server'),
        amount: 1250.5,
        date: '2026-11-30',
        memberId: member.id,
        note: 'Paid by card',
      });
      expect(cost).toMatchObject({
        kind: 'COST',
        title: 'Railway server, November',
        amount: '1250.50',
        date: '2026-11-30',
        member: { id: member.id, name: member.name },
        recordedBy: { id: admin.id },
      });

      const back = await addEntry({
        kind: 'RETURN',
        title: 'Paid back from store fees',
        category: 'ignored for a return',
        amount: 300,
        date: '2026-12-01',
        memberId: member.id,
      });
      expect(back).toMatchObject({ kind: 'RETURN', category: null });

      expect(await memberById(member.id)).toMatchObject({
        spent: '1250.50',
        returned: '300.00',
        balance: '950.50',
        entries: 2,
        lastEntryOn: '2026-12-01',
      });
    });

    it('needs a category for a cost, and keeps the first spelling of one', async () => {
      const member = await addMember();
      const category = unique('Car rent');
      await platform
        .post('/ledger')
        .send({
          title: 'Taxi',
          amount: 500,
          date: '2026-10-01',
          memberId: member.id,
        })
        .expect(400);
      await addEntry({
        title: 'Car to the office',
        category,
        amount: 800,
        date: '2026-10-02',
        memberId: member.id,
      });
      const second = await addEntry({
        title: 'Car to the bank',
        category: category.toLowerCase(),
        amount: 600,
        date: '2026-10-03',
        memberId: member.id,
      });
      expect(second.category).toBe(category);
    });

    it('filters by kind, member, category, dates and text, with totals for the whole filter', async () => {
      const member = await addMember();
      const server = unique('Server');
      const transport = unique('Transport');
      await addEntry({
        title: 'Railway server',
        category: server,
        amount: 1000,
        date: '2026-01-10',
        memberId: member.id,
      });
      await addEntry({
        title: 'Car rent to the office',
        category: transport,
        amount: 250.5,
        date: '2026-02-05',
        memberId: member.id,
      });
      await addEntry({
        kind: 'RETURN',
        title: 'Paid back',
        amount: 300,
        date: '2026-02-20',
        memberId: member.id,
      });
      const list = async (query: string) =>
        (
          await platform
            .get(`/ledger?memberId=${member.id}&${query}`)
            .expect(200)
        ).body as {
          data: Entry[];
          nextCursor: string | null;
          totals: { cost: string; returned: string; entries: number };
        };

      const all = await list('');
      expect(all.totals).toEqual({
        cost: '1250.50',
        returned: '300.00',
        entries: 3,
      });
      expect(all.data.map((entry) => entry.date)).toEqual([
        '2026-02-20',
        '2026-02-05',
        '2026-01-10',
      ]);

      expect((await list('kind=COST')).data).toHaveLength(2);
      expect(
        (await list(`category=${encodeURIComponent(server.toUpperCase())}`))
          .data,
      ).toHaveLength(1);
      expect((await list('from=2026-02-01')).totals).toEqual({
        cost: '250.50',
        returned: '300.00',
        entries: 2,
      });
      expect((await list('to=2026-01-31')).data).toHaveLength(1);
      expect((await list('search=car%20RENT')).data[0].title).toBe(
        'Car rent to the office',
      );

      const first = await list('limit=2');
      expect(first.data).toHaveLength(2);
      expect(first.nextCursor).not.toBeNull();
      const rest = await list(`limit=2&cursor=${first.nextCursor}`);
      expect(rest.data.map((entry) => entry.date)).toEqual(['2026-01-10']);
      expect(rest.nextCursor).toBeNull();

      await platform.get('/ledger?from=2026-03-01&to=2026-02-01').expect(400);
    });

    it('corrects and deletes an entry', async () => {
      const member = await addMember();
      const other = await addMember();
      const entry = await addEntry({
        title: 'Trade licence',
        category: unique('Documentation'),
        amount: 3000,
        date: '2026-09-15',
        memberId: member.id,
      });

      const fixed = await platform
        .patch(`/ledger/${entry.id}`)
        .send({ amount: 3200, memberId: other.id, note: 'With the stamp fee' })
        .expect(200);
      expect(fixed.body).toMatchObject({
        amount: '3200.00',
        member: { id: other.id },
        category: entry.category,
      });

      // A return has no category; turning it back into a cost asks for one.
      const turned = await platform
        .patch(`/ledger/${entry.id}`)
        .send({ kind: 'RETURN' })
        .expect(200);
      expect(turned.body.category).toBeNull();
      await platform
        .patch(`/ledger/${entry.id}`)
        .send({ kind: 'COST' })
        .expect(400);
      await platform
        .patch(`/ledger/${entry.id}`)
        .send({ kind: 'COST', category: 'Licence' })
        .expect(200);

      await platform.delete(`/ledger/${entry.id}`).expect(204);
      await platform.delete(`/ledger/${entry.id}`).expect(404);
      await platform
        .patch(`/ledger/${entry.id}`)
        .send({ amount: 1 })
        .expect(404);
    });

    it('takes no new entries for an archived member but keeps their old ones editable', async () => {
      const member = await addMember();
      const entry = await addEntry({
        title: 'Logo design',
        category: unique('Design'),
        amount: 2500,
        date: '2026-08-01',
        memberId: member.id,
      });
      await platform
        .patch(`/members/${member.id}`)
        .send({ archived: true })
        .expect(200);

      await platform
        .post('/ledger')
        .send({
          title: 'Another logo',
          category: 'Design',
          amount: 100,
          date: '2026-08-02',
          memberId: member.id,
        })
        .expect(409);
      await platform
        .patch(`/ledger/${entry.id}`)
        .send({ title: 'Logo and brand colours' })
        .expect(200);

      await platform
        .patch(`/members/${member.id}`)
        .send({ archived: false })
        .expect(200);
      await addEntry({
        title: 'Another logo',
        category: 'Design',
        amount: 100,
        date: '2026-08-02',
        memberId: member.id,
      });
    });

    it('checks amounts, dates and the member', async () => {
      const member = await addMember();
      const valid = {
        title: 'Hosting',
        category: 'Server',
        amount: 100,
        date: '2026-05-05',
        memberId: member.id,
      };
      for (const wrong of [
        { amount: 0 },
        { amount: -5 },
        { amount: 10.555 },
        { amount: '100' },
        { date: '2026-02-30' },
        { date: '05-05-2026' },
        { title: '' },
        { kind: 'INCOME' },
      ]) {
        await platform
          .post('/ledger')
          .send({ ...valid, ...wrong })
          .expect(400);
      }
      await platform
        .post('/ledger')
        .send({ ...valid, memberId: randomUUID() })
        .expect(404);
    });
  });

  it('sums up all time, by category and by month', async () => {
    const before = (await platform.get('/ledger/summary').expect(200))
      .body as Summary;
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
    }).format(new Date());
    const member = await addMember();
    const category = unique('Marketing');
    await addEntry({
      title: 'Facebook ads',
      category,
      amount: 700,
      date: today,
      memberId: member.id,
    });
    await addEntry({
      kind: 'RETURN',
      title: 'Paid back',
      amount: 200,
      date: today,
      memberId: member.id,
    });

    const after = (await platform.get('/ledger/summary').expect(200))
      .body as Summary;
    const plus = (a: string, b: number) => (Number(a) + b).toFixed(2);
    expect(after.totals).toMatchObject({
      cost: plus(before.totals.cost, 700),
      returned: plus(before.totals.returned, 200),
      outstanding: plus(before.totals.outstanding, 500),
      costs: before.totals.costs + 1,
      returns: before.totals.returns + 1,
      thisMonthCost: plus(before.totals.thisMonthCost, 700),
    });
    expect(after.categories).toContainEqual({
      category,
      amount: '700.00',
      entries: 1,
    });
    expect(after.months).toHaveLength(12);
    const month = after.months[11];
    expect(month.month).toBe(today.slice(0, 7));
    expect(month.cost).toBe(plus(before.months[11].cost, 700));
    expect(month.returned).toBe(plus(before.months[11].returned, 200));
  });
});
