const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test_jwt_secret_key';
process.env.JWT_EXPIRES_IN = '1h';
process.env.NODE_ENV = 'test';

const app = require('../app');
const User = require('../models/User');
const Category = require('../models/Category');
const Post = require('../models/Post');

let mongoServer;

describe('Blog & Article Management API Integration Tests', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Category.deleteMany({}),
      Post.deleteMany({}),
    ]);
  });

  const registerAndGetAuth = async ({ name, email, password, role }) => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name, email, password, role });
    return res;
  };

  const createAdminAndToken = async () => {
    const admin = await User.create({
      name: 'Admin User',
      email: 'admin@test.com',
      password: 'Password123!',
      role: 'admin',
    });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.com', password: 'Password123!' });
    return { admin, token: loginRes.body.data.token };
  };

  describe('Authentication & Profile APIs', () => {
    it('registers a user, hashes password, blocks self-assigned admin role, and prevents duplicate email', async () => {
      const res = await registerAndGetAuth({
        name: 'Alice Author',
        email: 'Alice@Example.com',
        password: 'Password123!',
        role: 'admin',
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.user.email, 'alice@example.com');
      assert.equal(res.body.data.user.role, 'user');
      assert.equal(res.body.data.user.password, undefined);
      assert.ok(res.body.data.token);

      const stored = await User.findOne({ email: 'alice@example.com' }).select('+password');
      assert.ok(stored);
      assert.notEqual(stored.password, 'Password123!');

      const dupRes = await registerAndGetAuth({
        name: 'Alice Duplicate',
        email: 'alice@example.com',
        password: 'Password123!',
      });
      assert.equal(dupRes.status, 409);
    });

    it('logs in with valid credentials, rejects invalid credentials, and protects /api/profile', async () => {
      await registerAndGetAuth({
        name: 'Bob User',
        email: 'bob@example.com',
        password: 'Password123!',
      });

      const badLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'bob@example.com', password: 'WrongPassword' });
      assert.equal(badLogin.status, 401);

      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'bob@example.com', password: 'Password123!' });
      assert.equal(loginRes.status, 200);
      assert.equal(loginRes.body.data.user.password, undefined);
      const token = loginRes.body.data.token;

      const noAuthRes = await request(app).get('/api/profile');
      assert.equal(noAuthRes.status, 401);

      const badTokenRes = await request(app)
        .get('/api/profile')
        .set('Authorization', 'Bearer invalid.jwt.token');
      assert.equal(badTokenRes.status, 401);

      const profileRes = await request(app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${token}`);
      assert.equal(profileRes.status, 200);
      assert.equal(profileRes.body.data.user.email, 'bob@example.com');
      assert.equal(profileRes.body.data.user.password, undefined);
    });
  });

  describe('Category APIs', () => {
    it('restricts create/update/delete to admins and lists only active categories publicly', async () => {
      const userRes = await registerAndGetAuth({
        name: 'Regular User',
        email: 'user@example.com',
        password: 'Password123!',
      });
      const userToken = userRes.body.data.token;
      const { token: adminToken } = await createAdminAndToken();

      const forbiddenCreate = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Tech' });
      assert.equal(forbiddenCreate.status, 403);

      const activeCat = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Node.js', description: 'Node articles', status: 'active' });
      assert.equal(activeCat.status, 201);

      const inactiveCat = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Legacy', description: 'Old articles', status: 'inactive' });
      assert.equal(inactiveCat.status, 201);

      const publicList = await request(app).get('/api/categories');
      assert.equal(publicList.status, 200);
      assert.equal(publicList.body.count, 1);
      assert.equal(publicList.body.data[0].name, 'Node.js');

      const badIdUpdate = await request(app)
        .put('/api/categories/not-an-object-id')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Updated' });
      assert.equal(badIdUpdate.status, 400);

      const updateRes = await request(app)
        .put(`/api/categories/${activeCat.body.data._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ description: 'Updated Node articles' });
      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.data.description, 'Updated Node articles');

      const forbiddenDelete = await request(app)
        .delete(`/api/categories/${inactiveCat.body.data._id}`)
        .set('Authorization', `Bearer ${userToken}`);
      assert.equal(forbiddenDelete.status, 403);

      const deleteRes = await request(app)
        .delete(`/api/categories/${inactiveCat.body.data._id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(deleteRes.status, 200);
    });
  });

  describe('Post APIs, Business Rules & Ownership', () => {
    it('enforces category validation, draft visibility, publishedAt lifecycle, and ownership', async () => {
      const aliceRes = await registerAndGetAuth({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123!',
      });
      const bobRes = await registerAndGetAuth({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'Password123!',
      });
      const aliceToken = aliceRes.body.data.token;
      const aliceId = aliceRes.body.data.user._id;
      const bobToken = bobRes.body.data.token;
      const bobId = bobRes.body.data.user._id;

      const { token: adminToken } = await createAdminAndToken();

      const activeCatRes = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Engineering', status: 'active' });
      const activeCatId = activeCatRes.body.data._id;

      const inactiveCatRes = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Archived', status: 'inactive' });
      const inactiveCatId = inactiveCatRes.body.data._id;

      // Cannot assign invalid category ID
      const invalidCatPost = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ title: 'Bad Cat', content: 'Body', category_id: '12345' });
      assert.equal(invalidCatPost.status, 400);

      // Cannot assign inactive category
      const inactiveCatPost = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ title: 'Inactive Cat', content: 'Body', category_id: inactiveCatId });
      assert.equal(inactiveCatPost.status, 400);

      // Creating post ignores client-supplied user_id and sets authenticated user
      const draftRes = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          user_id: bobId,
          category_id: activeCatId,
          title: 'Alice Draft Post',
          content: 'Draft content about Node.js',
          status: 'draft',
          tags: ['nodejs', 'draft'],
        });
      assert.equal(draftRes.status, 201);
      assert.equal(draftRes.body.data.user_id._id, aliceId);
      assert.equal(draftRes.body.data.status, 'draft');
      assert.equal(draftRes.body.data.publishedAt, null);
      const draftId = draftRes.body.data._id;

      // Draft must NOT appear in public listing
      const publicBeforePublish = await request(app).get('/api/posts');
      assert.equal(publicBeforePublish.status, 200);
      assert.equal(publicBeforePublish.body.data.length, 0);

      // Unauthenticated user and Bob cannot access Alice's draft
      const anonDraftAccess = await request(app).get(`/api/posts/${draftId}`);
      assert.equal(anonDraftAccess.status, 403);

      const bobDraftAccess = await request(app)
        .get(`/api/posts/${draftId}`)
        .set('Authorization', `Bearer ${bobToken}`);
      assert.equal(bobDraftAccess.status, 403);

      // Alice can view her own draft via /my-posts and /:id
      const aliceDraftDetail = await request(app)
        .get(`/api/posts/${draftId}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      assert.equal(aliceDraftDetail.status, 200);

      const aliceMyPosts = await request(app)
        .get('/api/posts/my-posts')
        .set('Authorization', `Bearer ${aliceToken}`);
      assert.equal(aliceMyPosts.status, 200);
      assert.equal(aliceMyPosts.body.data.length, 1);

      // Bob cannot update or delete Alice's post
      const bobUpdate = await request(app)
        .put(`/api/posts/${draftId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ title: 'Hijacked' });
      assert.equal(bobUpdate.status, 403);

      const bobPatch = await request(app)
        .patch(`/api/posts/${draftId}/status`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ status: 'published' });
      assert.equal(bobPatch.status, 403);

      const bobDelete = await request(app)
        .delete(`/api/posts/${draftId}`)
        .set('Authorization', `Bearer ${bobToken}`);
      assert.equal(bobDelete.status, 403);

      // Alice publishes her draft -> publishedAt must be set
      const publishRes = await request(app)
        .patch(`/api/posts/${draftId}/status`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ status: 'published' });
      assert.equal(publishRes.status, 200);
      assert.equal(publishRes.body.data.status, 'published');
      const originalPublishedAt = publishRes.body.data.publishedAt;
      assert.ok(originalPublishedAt);

      // Wait briefly and update the published post -> publishedAt must NOT reset
      await new Promise((r) => setTimeout(r, 25));
      const updateRes = await request(app)
        .put(`/api/posts/${draftId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ title: 'Alice Published Post Updated', status: 'published' });
      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.data.publishedAt, originalPublishedAt);

      // Public listing now shows it
      const publicAfterPublish = await request(app).get('/api/posts');
      assert.equal(publicAfterPublish.status, 200);
      assert.equal(publicAfterPublish.body.data.length, 1);

      // Alice deletes her own post
      const deleteRes = await request(app)
        .delete(`/api/posts/${draftId}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      assert.equal(deleteRes.status, 200);

      const afterDeleteGet = await request(app).get(`/api/posts/${draftId}`);
      assert.equal(afterDeleteGet.status, 404);
    });
  });

  describe('Pagination, Search, Filtering & Sorting on GET /api/posts', () => {
    it('supports page, limit, search, category, tags, sortBy, and order', async () => {
      const authorRes = await registerAndGetAuth({
        name: 'Author',
        email: 'author@example.com',
        password: 'Password123!',
      });
      const token = authorRes.body.data.token;
      const { token: adminToken } = await createAdminAndToken();

      const cat1 = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Backend' });
      const cat2 = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Frontend' });

      const cat1Id = cat1.body.data._id;
      const cat2Id = cat2.body.data._id;

      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Alpha Nodejs Guide',
          content: 'Deep dive into event loop',
          category_id: cat1Id,
          status: 'published',
          tags: ['nodejs', 'backend'],
        });

      await new Promise((r) => setTimeout(r, 15));

      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Beta Express Patterns',
          content: 'Building APIs with nodejs and Express',
          category_id: cat1Id,
          status: 'published',
          tags: ['express', 'api'],
        });

      await new Promise((r) => setTimeout(r, 15));

      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Gamma CSS Grid',
          content: 'Modern web layouts',
          category_id: cat2Id,
          status: 'published',
          tags: ['css'],
        });

      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Hidden Nodejs Draft',
          content: 'Should not show up',
          category_id: cat1Id,
          status: 'draft',
          tags: ['nodejs'],
        });

      // Search by title/content (matches Alpha & Beta, excludes draft)
      const searchRes = await request(app).get('/api/posts?search=nodejs&sortBy=title&order=asc');
      assert.equal(searchRes.status, 200);
      assert.equal(searchRes.body.data.length, 2);
      assert.equal(searchRes.body.data[0].title, 'Alpha Nodejs Guide');
      assert.equal(searchRes.body.data[1].title, 'Beta Express Patterns');

      // Filter by category + pagination
      const catPageRes = await request(app).get(
        `/api/posts?category=${cat1Id}&page=1&limit=1&sortBy=publishedAt&order=desc`
      );
      assert.equal(catPageRes.status, 200);
      assert.equal(catPageRes.body.data.length, 1);
      assert.equal(catPageRes.body.data[0].title, 'Beta Express Patterns');
      assert.equal(catPageRes.body.pagination.total, 2);
      assert.equal(catPageRes.body.pagination.totalPages, 2);
      assert.equal(catPageRes.body.pagination.hasNextPage, true);

      // Filter by tags
      const tagRes = await request(app).get('/api/posts?tags=css');
      assert.equal(tagRes.status, 200);
      assert.equal(tagRes.body.data.length, 1);
      assert.equal(tagRes.body.data[0].title, 'Gamma CSS Grid');

      // Reject invalid query parameters
      const badSortRes = await request(app).get('/api/posts?sortBy=password');
      assert.equal(badSortRes.status, 400);
    });
  });
});
