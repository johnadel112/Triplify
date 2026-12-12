import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { Connection, Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { AccountStatus, UserRole } from '../src/common/domain';
import { User } from '../src/users/user.schema';
import { PROVIDER_MANAGEMENT } from '../src/integrations/contracts';
import { configureApp } from '../src/bootstrap';
import { BlogPost, BlogPostStatus } from '../src/blog/blog-post.schema';
import { BlogComment, PostLike } from '../src/blog/blog.schema';
import { Review } from '../src/hotel-bookings/review.schema';
import { Itinerary } from '../src/itineraries/itineraries.schema';
import { Report } from '../src/reports/reports.schema';

/** GEN-09/GEN-10: reports lead to real hidden/deleted content on the public endpoints. */
describe('Content moderation through reports (GEN-09, GEN-10)', () => {
  let mongo: MongoMemoryReplSet;
  let app: INestApplication;
  let users: Model<User>;
  let posts: Model<BlogPost>;
  let comments: Model<BlogComment>;
  let likes: Model<PostLike>;
  let reviews: Model<Review>;
  let itineraries: Model<Itinerary>;
  let reports: Model<Report>;
  let passwordHash: string;
  const password = 'Secure12345';

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];
  const csrf = (t: request.Test) =>
    t.set('Origin', 'http://localhost:5173').set('X-Triplify-CSRF', '1');
  const post = (path: string, cookies: string[] = []) =>
    csrf(request(server()).post(`/api${path}`)).set('Cookie', cookies);
  const patch = (path: string, cookies: string[] = []) =>
    csrf(request(server()).patch(`/api${path}`)).set('Cookie', cookies);
  const del = (path: string, cookies: string[] = []) =>
    csrf(request(server()).delete(`/api${path}`)).set('Cookie', cookies);
  const get = (path: string, cookies: string[] = []) =>
    request(server()).get(`/api${path}`).set('Cookie', cookies);

  async function account(role = UserRole.USER) {
    const user = await users.create({
      name: `Person ${new Types.ObjectId().toString().slice(-4)}`,
      email: `${new Types.ObjectId().toString()}@example.com`,
      passwordHash,
      role,
    });
    const response = await post('/auth/login').send({ email: user.email, password });
    expect(response.status).toBe(200);
    const cookies = (response.headers['set-cookie'] as unknown as string[]).map(
      (v) => v.split(';')[0],
    );
    return { user, cookies };
  }

  const publishedPost = (authorId: Types.ObjectId) =>
    posts.create({
      authorId,
      title: 'Spam post',
      body: 'Buy now',
      status: BlogPostStatus.PUBLISHED,
      publishedAt: new Date(),
    });
  const publicItinerary = (userId: Types.ObjectId) =>
    itineraries.create({
      userId,
      title: 'Cairo weekend',
      countries: ['EG'],
      startDate: '2027-01-10',
      isPublic: true,
    });

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1 },
      binary: { version: process.env.MONGOMS_VERSION ?? '7.0.24' },
    });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongo.getUri();
    process.env.JWT_ACCESS_SECRET = 'test-only-'.repeat(8);
    process.env.FRONTEND_URL = 'http://localhost:5173';
    process.env.COOKIE_SECURE = 'false';
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PROVIDER_MANAGEMENT)
      .useValue({ verifyProvider: jest.fn(), setProviderActive: jest.fn() })
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(false);
    configureApp(app);
    await app.init();
    users = app.get(getModelToken(User.name));
    posts = app.get(getModelToken(BlogPost.name));
    comments = app.get(getModelToken(BlogComment.name));
    likes = app.get(getModelToken(PostLike.name));
    reviews = app.get(getModelToken(Review.name));
    itineraries = app.get(getModelToken(Itinerary.name));
    reports = app.get(getModelToken(Report.name));
    const db = app.get<Connection>(getConnectionToken());
    await Promise.all(Object.values(db.models).map((model) => model.init()));
    passwordHash = await hash(password, 10);
  });

  beforeEach(async () => {
    app.get<ThrottlerStorageService>(ThrottlerStorage).onApplicationShutdown();
    const db = app.get<Connection>(getConnectionToken());
    await Promise.all(Object.values(db.models).map((model) => model.deleteMany({})));
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('hiding a reported post removes it from public pages and settles all its reports', async () => {
    const author = await account();
    const reporterA = await account();
    const reporterB = await account();
    const admin = await account(UserRole.ADMIN);
    const spam = await publishedPost(author.user._id);
    const target = { targetType: 'POST', targetId: spam.id as string, reason: 'Spam content' };

    await get(`/blog/posts/${spam.id as string}`).expect(200);
    const first = await post('/reports', reporterA.cookies).send(target).expect(201);
    await post('/reports', reporterB.cookies).send(target).expect(201);
    await post('/reports', reporterA.cookies).send(target).expect(409);

    // GEN-10: the admin sees what was reported, with a link to it.
    const listed = await get('/admin/reports?targetType=POST', admin.cookies).expect(200);
    expect(listed.body.items[0].target).toMatchObject({
      exists: true,
      hidden: false,
      title: spam.title,
      link: `/blog/${spam.id as string}`,
    });

    await patch(`/admin/reports/${first.body._id ?? first.body.id}`, admin.cookies)
      .send({ action: 'HIDE' })
      .expect(200);
    expect((await get('/admin/reports?targetType=POST', admin.cookies).expect(200)).body.items[0].target.hidden).toBe(true);

    await get(`/blog/posts/${spam.id as string}`).expect(404);
    expect((await get('/blog/posts').expect(200)).body.total).toBe(0);
    expect((await get(`/blog/authors/${author.user.id as string}`).expect(200)).body).toMatchObject(
      {
        posts: { total: 0 },
      },
    );
    expect(await reports.countDocuments({ status: 'RESOLVED_HIDDEN' })).toBe(2);
    await patch(`/admin/reports/${first.body._id ?? first.body.id}`, admin.cookies)
      .send({ action: 'DELETE' })
      .expect(409);
  });

  it('deleting a post through the admin endpoint also removes its comments and likes', async () => {
    const author = await account();
    const admin = await account(UserRole.ADMIN);
    const spam = await publishedPost(author.user._id);
    await comments.create({ postId: spam._id, userId: author.user._id, content: 'hi' });
    await likes.create({ postId: spam._id, userId: author.user._id });

    await del(`/admin/content/POST/${spam.id as string}`, admin.cookies).expect(200);

    expect(await posts.exists({ _id: spam._id })).toBeNull();
    expect(await comments.countDocuments({ postId: spam._id })).toBe(0);
    expect(await likes.countDocuments({ postId: spam._id })).toBe(0);
    await del(`/admin/content/POST/${spam.id as string}`, admin.cookies).expect(404);
  });

  it('ACC-12: posts and public itineraries of a deactivated author are hidden', async () => {
    const author = await account();
    const reader = await account();
    const admin = await account(UserRole.ADMIN);
    const live = await publishedPost(author.user._id);
    const trip = await publicItinerary(author.user._id);
    await get(`/blog/posts/${live.id as string}`).expect(200);
    await get(`/itineraries/public/${trip.id as string}`).expect(200);

    await users.updateOne({ _id: author.user._id }, { $set: { status: AccountStatus.DEACTIVATED } });

    expect(JSON.stringify((await get('/blog/posts').expect(200)).body)).not.toContain(live.id as string);
    await get(`/blog/posts/${live.id as string}`).expect(404);
    await get(`/blog/posts/${live.id as string}/comments`).expect(404);
    await post(`/blog/posts/${live.id as string}/like`, reader.cookies).expect(404);
    await post(`/blog/posts/${live.id as string}/comments`, reader.cookies).send({ content: 'hi' }).expect(404);
    expect(JSON.stringify((await get('/itineraries/public/search').expect(200)).body)).not.toContain(trip.id as string);
    await get(`/itineraries/public/${trip.id as string}`).expect(404);
    await get(`/itineraries/${trip.id as string}`, reader.cookies).expect(403);
    await post(`/itineraries/${trip.id as string}/clone`, reader.cookies).send({}).expect(403);
    // Admins can still inspect it.
    await get(`/itineraries/${trip.id as string}`, admin.cookies).expect(200);
  });

  it('BLG-05: rejects non-string and over-long comments with 400', async () => {
    const author = await account();
    const live = await publishedPost(author.user._id);
    const path = `/blog/posts/${live.id as string}/comments`;
    await post(path, author.cookies).send({ content: 123 }).expect(400);
    await post(path, author.cookies).send({ content: 'x'.repeat(501) }).expect(400);
    await post(path, author.cookies).send({ content: 'ok', extra: true }).expect(400);
    await post(path, author.cookies).send({ content: 'Nice post' }).expect(201);
  });


  it('BLG-09: ranks search before pagination and excludes hidden comments', async () => {
    const author = await account();
    const rows = await posts.insertMany(
      Array.from({ length: 12 }, (_, index) => ({
        authorId: author.user._id,
        title: 'Ranking journey ' + index,
        body: 'Travel story',
        status: BlogPostStatus.PUBLISHED,
        publishedAt: new Date(Date.UTC(2026, 0, index + 1)),
      })),
    );

    await likes.create({
      postId: rows[0]._id,
      userId: author.user._id,
    });

    await comments.insertMany([
      { postId: rows[0]._id, userId: author.user._id, content: 'Visible' },
      { postId: rows[1]._id, userId: author.user._id, content: 'Visible' },
      { postId: rows[2]._id, userId: author.user._id, content: 'Visible' },
      { postId: rows[11]._id, userId: author.user._id, content: 'Hidden', hidden: true },
    ]);

    const first = await get('/blog/posts?q=Ranking&page=1').expect(200);
    const second = await get('/blog/posts?q=Ranking&page=2').expect(200);

    expect(first.body.total).toBe(12);
    expect(first.body.items).toHaveLength(10);
    expect(second.body.items).toHaveLength(2);

    expect(first.body.items[0]).toMatchObject({
      id: String(rows[0]._id),
      likeCount: 1,
      commentCount: 1,
    });

    expect(first.body.items[1].id).toBe(String(rows[2]._id));
    expect(first.body.items[2].id).toBe(String(rows[1]._id));

    expect(second.body.items.map((item: { id: string }) => item.id))
      .toEqual([String(rows[4]._id), String(rows[3]._id)]);

    const detail = await get('/blog/posts/' + rows[11]._id).expect(200);
    expect(detail.body.commentCount).toBe(0);
  });

  it('BLG-06: viewer like status is private and persists', async () => {
    const author = await account();
    const reader = await account();
    const live = await publishedPost(author.user._id);
    const base = '/blog/posts/' + live._id;

    await get(base + '/viewer-state').expect(401);

    expect((await get(base + '/viewer-state', reader.cookies)
      .expect(200)).body.liked).toBe(false);

    await post(base + '/like', reader.cookies).expect(201);

    expect((await get(base + '/viewer-state', reader.cookies)
      .expect(200)).body.liked).toBe(true);

    expect((await get(base + '/viewer-state', author.cookies)
      .expect(200)).body.liked).toBe(false);

    await post(base + '/like', reader.cookies).expect(201);

    expect((await get(base + '/viewer-state', reader.cookies)
      .expect(200)).body.liked).toBe(false);

    await posts.updateOne(
      { _id: live._id },
      { $set: { hidden: true } },
    );

    await get(base + '/viewer-state', reader.cookies).expect(404);
  });

  it('BLG-06: likes toggle on published posts only', async () => {
    const author = await account();
    const reader = await account();
    const live = await publishedPost(author.user._id);
    const liked = await post(`/blog/posts/${live.id as string}/like`, reader.cookies).expect(201);
    expect(liked.body.liked).toBe(true);
    const unliked = await post(`/blog/posts/${live.id as string}/like`, reader.cookies).expect(201);
    expect(unliked.body.liked).toBe(false);

    await post(`/blog/posts/${new Types.ObjectId().toString()}/like`, reader.cookies).expect(404);
    const draft = await posts.create({ authorId: author.user._id, title: 'Draft', body: 'Not yet' });
    await post(`/blog/posts/${draft.id as string}/like`, reader.cookies).expect(404);
    await posts.updateOne({ _id: live._id }, { $set: { hidden: true } });
    await post(`/blog/posts/${live.id as string}/like`, reader.cookies).expect(404);
    expect(await likes.countDocuments({ userId: reader.user._id })).toBe(0);
  });

  it('BLG-05: publicly lists only visible comments with stable pagination and safe authors', async () => {
    const author = await account();
    const deactivated = await account();
    const postDoc = await publishedPost(author.user._id);
    await users.updateOne({ _id: deactivated.user._id }, { $set: { status: AccountStatus.DEACTIVATED } });
    const rows = Array.from({ length: 12 }, (_, index) => ({
      postId: postDoc._id,
      userId: index === 11 ? deactivated.user._id : author.user._id,
      content: `visible-${index}`,
      createdAt: new Date(Date.now() + index * 1000),
      updatedAt: new Date(Date.now() + index * 1000),
    }));
    await comments.insertMany(rows);
    await comments.create({ postId: postDoc._id, userId: author.user._id, content: 'hidden', hidden: true });
    const deleted = await comments.create({ postId: postDoc._id, userId: author.user._id, content: 'deleted' });
    await comments.deleteOne({ _id: deleted._id });

    const first = await get(`/blog/posts/${postDoc._id}/comments?page=1`).expect(200);
    const second = await get(`/blog/posts/${postDoc._id}/comments?page=2`).expect(200);
    expect(first.body).toMatchObject({ total: 12, page: 1, pageCount: 2 });
    expect(first.body.items).toHaveLength(10);
    expect(second.body.items).toHaveLength(2);
    expect(first.body.items[0]).toMatchObject({ content: 'visible-11', author: { name: 'Deleted user' } });
    expect(JSON.stringify([first.body, second.body])).not.toContain('hidden');
    expect(JSON.stringify([first.body, second.body])).not.toContain('deleted');
    await posts.updateOne({ _id: postDoc._id }, { $set: { hidden: true } });
    await get(`/blog/posts/${postDoc._id}/comments`).expect(404);
  });

  it('hiding a review removes it from hotel reviews and the average rating', async () => {
    const reviewer = await account();
    const admin = await account(UserRole.ADMIN);
    const hotelId = new Types.ObjectId();
    const bad = await reviews.create({
      bookingId: new Types.ObjectId(),
      hotelId,
      userId: reviewer.user._id,
      rating: 1,
      text: 'Abusive text',
    });
    await reviews.create({
      bookingId: new Types.ObjectId(),
      hotelId,
      userId: reviewer.user._id,
      rating: 5,
    });
    expect((await get(`/hotels/${hotelId.toString()}/reviews`).expect(200)).body).toMatchObject({
      ratingCount: 2,
      averageRating: 3,
    });

    const report = await post('/reports', reviewer.cookies)
      .send({ targetType: 'REVIEW', targetId: bad.id as string, reason: 'Abusive language' })
      .expect(201);
    await patch(`/admin/reports/${report.body._id ?? report.body.id}`, admin.cookies)
      .send({ action: 'HIDE' })
      .expect(200);

    expect((await get(`/hotels/${hotelId.toString()}/reviews`).expect(200)).body).toMatchObject({
      ratingCount: 1,
      averageRating: 5,
    });
  });

  it('a hidden itinerary leaves public search and cannot be cloned, but its owner keeps it', async () => {
    const owner = await account();
    const other = await account();
    const admin = await account(UserRole.ADMIN);
    const trip = await publicItinerary(owner.user._id);
    expect((await get('/itineraries/public/search').expect(200)).body.items).toHaveLength(1);

    await del(`/admin/content/ITINERARY/${trip.id as string}`, admin.cookies).expect(200);
    // DELETE removes it entirely; a second itinerary is used for hiding.
    expect(await itineraries.exists({ _id: trip._id })).toBeNull();

    const hiddenTrip = await publicItinerary(owner.user._id);
    const report = await post('/reports', other.cookies)
      .send({ targetType: 'ITINERARY', targetId: hiddenTrip.id as string, reason: 'Misleading' })
      .expect(201);
    await patch(`/admin/reports/${report.body._id ?? report.body.id}`, admin.cookies)
      .send({ action: 'HIDE' })
      .expect(200);

    expect((await get('/itineraries/public/search').expect(200)).body.items).toHaveLength(0);
    await get(`/itineraries/public/${hiddenTrip.id as string}`).expect(404);
    await post(`/itineraries/${hiddenTrip.id as string}/clone`, other.cookies)
      .send({})
      .expect(403);
    await get(`/itineraries/${hiddenTrip.id as string}`, owner.cookies).expect(200);
  });

  it('ITN-14: a malformed itinerary id in the budget summary is a 400, not a server error', async () => {
    const owner = await account();
    const res = await request(server())
      .get('/api/itineraries/not-an-id/budget-summary')
      .set('Cookie', owner.cookies)
      .expect(400);
    expect(res.body.statusCode).toBe(400);
  });

  it('rejects unknown content types, invalid ids and missing content', async () => {
    const admin = await account(UserRole.ADMIN);
    const user = await account();
    await del(`/admin/content/VIDEO/${new Types.ObjectId().toString()}`, admin.cookies).expect(400);
    await del(`/admin/content/REVIEW/${new Types.ObjectId().toString()}`, admin.cookies).expect(
      404,
    );
    await post('/reports', user.cookies)
      .send({ targetType: 'POST', targetId: 'not-an-id', reason: 'Spam content' })
      .expect(400);
    await del(`/admin/content/POST/${new Types.ObjectId().toString()}`, user.cookies).expect(403);
  });
});
