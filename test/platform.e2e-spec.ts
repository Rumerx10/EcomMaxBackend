import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import {
  createApp,
  createPlatformAdmin,
  createStore,
  createUser,
  login,
  PASSWORD,
  PLATFORM_DOMAIN,
  platformClient,
  storeClient,
} from './helpers.js';

describe('Superadmin panel and store setup (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let admin: Awaited<ReturnType<typeof createPlatformAdmin>>;
  let platform: ReturnType<typeof platformClient>;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    admin = await createPlatformAdmin(app, prisma);
    platform = platformClient(app, admin.token);
  });

  afterAll(async () => {
    await app.close();
  });

  const sellerLogin = (username: string, password = PASSWORD) =>
    request(app.getHttpServer())
      .post('/api/v1/auth/seller-login')
      .send({ username, password });

  let orderNumber = 5000;
  const addOrder = async (
    sellerId: string,
    totalAmount: number,
    status: 'DELIVERED' | 'CANCELLED' = 'DELIVERED',
  ) => {
    const buyer = await createUser(prisma, sellerId);
    await prisma.order.create({
      data: {
        sellerId,
        orderNumber: orderNumber++,
        userId: buyer.id,
        status,
        paymentStatus: status === 'DELIVERED' ? 'PAID' : 'FAILED',
        subtotal: totalAmount,
        totalAmount,
        shippingMethod: 'Standard',
        shipName: 'Buyer',
        shipPhone: buyer.phone,
        shipDistrict: 'Dhaka',
        shipThana: 'Gulshan',
        shipVillageOrWard: 'Ward 1',
      },
    });
  };

  describe('superadmin sign-in', () => {
    it('signs in with username and password, and only then', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/platform/auth/login')
        .send({ username: admin.username, password: 'wrong password' })
        .expect(401);
      const me = await platform.get('/auth/me').expect(200);
      expect(me.body).toMatchObject({ id: admin.id, username: admin.username });
      expect(me.body.passwordHash).toBeUndefined();
      await request(app.getHttpServer())
        .get('/api/v1/platform/overview')
        .expect(401);
    });

    it('keeps store tokens and superadmin tokens apart', async () => {
      const store = await createStore(prisma);
      const owner = await login(app, store.host, store.owner.phone);
      await platformClient(app, owner.accessToken).get('/overview').expect(401);
      await storeClient(app, store.host, admin.token)
        .get('/store/settings')
        .expect(401);
    });

    it('a blocked superadmin, or one whose password changed, is out at once', async () => {
      const other = await createPlatformAdmin(app, prisma);
      const changed = await platformClient(app, other.token)
        .post('/auth/password')
        .send({
          currentPassword: PASSWORD,
          newPassword: 'a brand new password',
        })
        .expect(200);
      await platformClient(app, changed.body.accessToken)
        .get('/auth/me')
        .expect(200);

      await prisma.platformAdmin.update({
        where: { id: other.id },
        data: { isActive: false },
      });
      await platformClient(app, changed.body.accessToken)
        .get('/auth/me')
        .expect(401);
    });
  });

  describe('opening a store and its first sign-in', () => {
    let storeId: string;
    let accessToken: string;
    let refreshToken: string;
    let host: string;

    it('needs only the store name and the owner sign-in', async () => {
      const res = await platform
        .post('/sellers')
        .send({
          name: 'Rahim Electronics',
          owner: {
            name: 'Rahim Uddin',
            username: 'Rahim.Owner',
            password: PASSWORD,
          },
        })
        .expect(201);
      expect(res.body.store).toMatchObject({
        name: 'Rahim Electronics',
        status: 'PENDING',
        email: null,
        phone: null,
        setupCompletedAt: null,
      });
      expect(res.body.store.slug).toMatch(/^rahim-electronics(-[0-9a-f]{6})?$/);
      expect(res.body.owner).toMatchObject({
        role: 'OWNER',
        username: 'rahim.owner',
        phone: null,
      });
      storeId = res.body.store.id;
    });

    it('refuses an owner username another store owner has', async () => {
      const res = await platform
        .post('/sellers')
        .send({
          name: 'Rahim Electronics',
          owner: {
            name: 'Someone',
            username: 'rahim.owner',
            password: PASSWORD,
          },
        })
        .expect(409);
      expect(res.body.message).toMatch(/username/);
    });

    it('the owner signs in by username alone and learns which store is theirs', async () => {
      await sellerLogin('rahim.owner', 'wrong password').expect(401);
      await sellerLogin('nobody-here').expect(401);

      const res = await sellerLogin('Rahim.Owner').expect(200);
      expect(res.body.store).toMatchObject({
        id: storeId,
        status: 'PENDING',
        setupComplete: false,
      });
      expect(res.body.store.host).toBe(
        `${res.body.store.slug}.${PLATFORM_DOMAIN}`,
      );
      ({
        accessToken,
        refreshToken,
        store: { host },
      } = res.body);

      const settings = await storeClient(app, host, accessToken)
        .get('/store/settings')
        .expect(200);
      expect(settings.body.setupCompletedAt).toBeNull();
    });

    it('refuses a reserved or taken address in the setup', async () => {
      const details = { email: 'Hello@Rahim.com', phone: '+8809612111111' };
      await storeClient(app, host, accessToken)
        .post('/store/setup')
        .send({ ...details, slug: 'admin' })
        .expect(400);
      const other = await createStore(prisma);
      const taken = await storeClient(app, host, accessToken)
        .post('/store/setup')
        .send({ ...details, slug: other.slug })
        .expect(409);
      expect(taken.body.message).toBe(
        'Another store already uses this address',
      );
    });

    it('finishing the setup moves the store to its address and opens it', async () => {
      const res = await storeClient(app, host, accessToken)
        .post('/store/setup')
        .send({
          slug: 'rahim-shop',
          email: 'Hello@Rahim.com',
          phone: '+8809612111111',
          address: 'Mirpur 10, Dhaka',
        })
        .expect(200);
      expect(res.body).toMatchObject({
        slug: 'rahim-shop',
        status: 'ACTIVE',
        email: 'hello@rahim.com',
        primaryHost: `rahim-shop.${PLATFORM_DOMAIN}`,
      });
      expect(res.body.setupCompletedAt).not.toBeNull();

      // The old address is gone; the same sign-in works at the new one.
      await storeClient(app, host, accessToken).get('/store').expect(404);
      const newHost = `rahim-shop.${PLATFORM_DOMAIN}`;
      await storeClient(app, newHost).get('/categories').expect(200);
      await storeClient(app, newHost, accessToken)
        .get('/store/settings')
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Seller-Host', newHost)
        .send({ refreshToken })
        .expect(200);

      const again = await sellerLogin('rahim.owner').expect(200);
      expect(again.body.store).toMatchObject({
        slug: 'rahim-shop',
        setupComplete: true,
      });
    });

    it('only the owner sets the store up or changes its address', async () => {
      const manager = await createUser(prisma, storeId, 'MANAGER');
      const { accessToken: managerToken } = await login(
        app,
        `rahim-shop.${PLATFORM_DOMAIN}`,
        manager.phone,
      );
      await storeClient(app, `rahim-shop.${PLATFORM_DOMAIN}`, managerToken)
        .patch('/store/slug')
        .send({ slug: 'rahim-bazar' })
        .expect(403);
    });
  });

  describe('the store list and the owner account', () => {
    it('lists stores with their owner, customers, orders and revenue', async () => {
      const store = await createStore(prisma);
      await addOrder(store.id, 1500);
      await addOrder(store.id, 2500);
      await addOrder(store.id, 9999, 'CANCELLED');

      const res = await platform
        .get(`/sellers?search=${store.slug}`)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        id: store.id,
        status: 'ACTIVE',
        setupComplete: false,
        orders: 2,
        revenue: '4000.00',
        customers: 3,
        owner: { id: store.owner.id, isActive: true },
      });

      const detail = await platform.get(`/sellers/${store.id}`).expect(200);
      expect(detail.body).toMatchObject({
        revenue: '4000.00',
        collected: '4000.00',
        revenueThisMonth: '4000.00',
        managers: 0,
        domains: [],
      });
      await platform
        .get('/sellers/0192f3c4-0000-7000-8000-000000000000')
        .expect(404);
    });

    it('filters by status and pages with a cursor', async () => {
      const suspended = await createStore(prisma, 'SUSPENDED');
      const res = await platform
        .get('/sellers?status=SUSPENDED&limit=100')
        .expect(200);
      expect(res.body.data.map((s: { id: string }) => s.id)).toContain(
        suspended.id,
      );
      expect(
        res.body.data.every(
          (s: { status: string }) => s.status === 'SUSPENDED',
        ),
      ).toBe(true);

      const waiting = await platform
        .get('/sellers?setup=pending&limit=100')
        .expect(200);
      expect(waiting.body.data.length).toBeGreaterThan(0);
      expect(
        waiting.body.data.every(
          (s: { setupComplete: boolean }) => !s.setupComplete,
        ),
      ).toBe(true);

      const first = await platform.get('/sellers?limit=1').expect(200);
      expect(first.body.nextCursor).toBeTruthy();
      const second = await platform
        .get(`/sellers?limit=1&cursor=${first.body.nextCursor}`)
        .expect(200);
      expect(second.body.data[0].id).not.toBe(first.body.data[0].id);
    });

    it("resets the owner's password and signs them out everywhere", async () => {
      const store = await createStore(prisma);
      await prisma.user.update({
        where: { id: store.owner.id },
        data: { username: `owner-${store.slug}` },
      });
      const before = await login(app, store.host, store.owner.phone);

      await platform
        .patch(`/sellers/${store.id}/owner`)
        .send({ password: 'a new owner password' })
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Seller-Host', store.host)
        .send({ refreshToken: before.refreshToken })
        .expect(401);
      await sellerLogin(`owner-${store.slug}`, 'a new owner password').expect(
        200,
      );

      await platform
        .patch(`/sellers/${store.id}/owner`)
        .send({ username: 'rahim.owner' })
        .expect(409);
    });

    it('a suspended store keeps its owner out of the seller centre', async () => {
      const store = await createStore(prisma);
      await prisma.user.update({
        where: { id: store.owner.id },
        data: { username: `owner-${store.slug}` },
      });
      await platform
        .patch(`/sellers/${store.id}/status`)
        .send({ status: 'SUSPENDED' })
        .expect(200);
      const res = await sellerLogin(`owner-${store.slug}`).expect(403);
      expect(res.body.message).toMatch(/not available/);
    });
  });

  describe('stores on domains of their own', () => {
    const shop = (host: string) =>
      request(app.getHttpServer())
        .get('/api/v1/store')
        .set('X-Seller-Host', host);
    const unique = () => Math.random().toString(36).slice(2, 8);

    it('a domain given at creation serves the store at once, www. included', async () => {
      const name = `mrinalini-${unique()}`;
      const res = await platform
        .post('/sellers')
        .send({
          name: 'Mrinalini',
          domain: `https://WWW.${name}.com/`,
          storefront: 'Mrinalini',
          owner: {
            name: 'Mrinalini Owner',
            username: `owner-${name}`,
            password: PASSWORD,
          },
        })
        .expect(201);
      expect(res.body.store).toMatchObject({
        primaryHost: `${name}.com`,
        storefront: 'mrinalini',
        status: 'PENDING',
      });

      for (const host of [`${name}.com`, `www.${name}.com`]) {
        const profile = await shop(host).expect(200);
        expect(profile.body).toMatchObject({
          id: res.body.store.id,
          name: 'Mrinalini',
          storefront: 'mrinalini',
          status: 'PENDING',
        });
      }
      // Not open yet: the shop itself stays closed until the owner finishes the setup.
      await request(app.getHttpServer())
        .get('/api/v1/categories')
        .set('X-Seller-Host', `${name}.com`)
        .expect(403);

      const again = await platform
        .post('/sellers')
        .send({
          name: 'Copycat',
          domain: `${name}.com`,
          owner: {
            name: 'Copy Cat',
            username: `copy-${name}`,
            password: PASSWORD,
          },
        })
        .expect(409);
      expect(again.body.message).toMatch(/already a store's domain/);
      await platform
        .post('/sellers')
        .send({
          name: 'Platformish',
          domain: `x.${PLATFORM_DOMAIN}`,
          owner: {
            name: 'Some One',
            username: `some-${name}`,
            password: PASSWORD,
          },
        })
        .expect(400);
    });

    it('the superadmin adds, switches and removes a store’s domains', async () => {
      const store = await createStore(prisma);
      const [first, second] = [`a-${unique()}.com`, `b-${unique()}.com`];
      const added = await platform
        .post(`/sellers/${store.id}/domains`)
        .send({ hostname: first })
        .expect(201);
      expect(added.body).toEqual([
        expect.objectContaining({
          hostname: first,
          isPrimary: true,
          verified: true,
        }),
      ]);
      const both = await platform
        .post(`/sellers/${store.id}/domains`)
        .send({ hostname: `www.${second}` })
        .expect(201);
      const secondId = both.body.find(
        (d: { hostname: string }) => d.hostname === second,
      ).id;
      expect(
        both.body.filter((d: { isPrimary: boolean }) => d.isPrimary),
      ).toHaveLength(1);

      await platform
        .post(`/sellers/${store.id}/domains/${secondId}/primary`)
        .expect(200);
      expect((await shop(second).expect(200)).body.primaryHost).toBe(second);
      expect((await shop(store.host).expect(200)).body.primaryHost).toBe(
        second,
      );

      await platform
        .delete(`/sellers/${store.id}/domains/${secondId}`)
        .expect(204);
      await shop(second).expect(404);
      const detail = await platform.get(`/sellers/${store.id}`).expect(200);
      expect(detail.body.domains).toEqual([
        expect.objectContaining({ hostname: first, isPrimary: true }),
      ]);
      expect(detail.body.primaryHost).toBe(first);

      // Another store's domain can't be taken.
      const rival = await createStore(prisma);
      await platform
        .post(`/sellers/${rival.id}/domains`)
        .send({ hostname: first })
        .expect(409);
    });

    it('the superadmin picks the shop design a store is served with', async () => {
      const store = await createStore(prisma);
      expect((await shop(store.host).expect(200)).body.storefront).toBeNull();
      const updated = await platform
        .patch(`/sellers/${store.id}`)
        .send({ storefront: 'next-power' })
        .expect(200);
      expect(updated.body.storefront).toBe('next-power');
      expect((await shop(store.host).expect(200)).body.storefront).toBe(
        'next-power',
      );
      await platform
        .patch(`/sellers/${store.id}`)
        .send({ storefront: 'Not a key!' })
        .expect(400);
      await platform
        .patch(`/sellers/${store.id}`)
        .send({ storefront: null })
        .expect(200);
      expect((await shop(store.host).expect(200)).body.storefront).toBeNull();
    });
  });

  describe('users of every store', () => {
    it('finds an account across stores and blocks it', async () => {
      const store = await createStore(prisma);
      const customer = await createUser(prisma, store.id);
      const session = await login(app, store.host, customer.phone);

      const found = await platform
        .get(`/users?search=${encodeURIComponent(customer.phone)}`)
        .expect(200);
      // Phones are unique per store only: other stores may have the same number.
      const match = found.body.data.find(
        (user: { id: string }) => user.id === customer.id,
      );
      expect(match).toMatchObject({
        role: 'CUSTOMER',
        phone: customer.phone,
        store: { id: store.id, slug: store.slug },
      });
      expect(match.passwordHash).toBeUndefined();

      await platform
        .patch(`/users/${customer.id}`)
        .send({ isActive: false })
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('X-Seller-Host', store.host)
        .send({ phone: customer.phone, password: PASSWORD })
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Seller-Host', store.host)
        .send({ refreshToken: session.refreshToken })
        .expect(401);

      await platform
        .patch(`/users/${customer.id}`)
        .send({ isActive: true })
        .expect(200);
      await login(app, store.host, customer.phone);
    });

    it('filters by store and role', async () => {
      const store = await createStore(prisma);
      await createUser(prisma, store.id, 'MANAGER');
      const res = await platform
        .get(`/users?sellerId=${store.id}&role=MANAGER`)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].role).toBe('MANAGER');
    });
  });

  describe('overview', () => {
    it('adds up stores, users, orders and revenue across the platform', async () => {
      const store = await createStore(prisma);
      await addOrder(store.id, 1000);

      const res = await platform.get('/overview').expect(200);
      const [stores, users, revenue] = await Promise.all([
        prisma.seller.count(),
        prisma.user.count(),
        prisma.order.aggregate({
          where: { status: { notIn: ['CANCELLED', 'RETURNED'] } },
          _sum: { totalAmount: true },
          _count: { _all: true },
        }),
      ]);
      expect(res.body.stores.total).toBe(stores);
      expect(
        res.body.stores.active +
          res.body.stores.pending +
          res.body.stores.suspended +
          res.body.stores.closed,
      ).toBe(stores);
      expect(res.body.users.total).toBe(users);
      expect(res.body.revenue.total).toEqual({
        orders: revenue._count._all,
        revenue: revenue._sum.totalAmount!.toFixed(2),
      });
      expect(res.body.months).toHaveLength(12);
      const thisMonth = res.body.months[11];
      expect(thisMonth.revenue).toBe(res.body.revenue.thisMonth.revenue);
      expect(thisMonth.orders).toBe(res.body.revenue.thisMonth.orders);
      expect(res.body.topStores.length).toBeGreaterThan(0);
      expect(res.body.recentStores[0]).toMatchObject({ id: store.id });
    });
  });
});
